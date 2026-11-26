import { beforeEach, describe, expect, it, vi } from "vitest";

import createMockRes from "test-utils/create-mock-res";

const { httpProxy, cache, cookieJar, logger } = vi.hoisted(() => {
  const store = new Map();
  return {
    httpProxy: vi.fn(),
    cache: {
      get: vi.fn((k) => (store.has(k) ? store.get(k) : null)),
      put: vi.fn((k, v) => store.set(k, v)),
      _reset: () => store.clear(),
    },
    cookieJar: { addCookieToJar: vi.fn(), setCookieHeader: vi.fn() },
    logger: { debug: vi.fn(), error: vi.fn() },
  };
});

vi.mock("memory-cache", () => ({ default: cache, ...cache }));
vi.mock("utils/logger", () => ({ default: () => logger }));
vi.mock("utils/proxy/http", () => ({ httpProxy }));
vi.mock("utils/proxy/cookie-jar", () => cookieJar);
vi.mock("widgets/widgets", () => ({
  default: { unifi: { api: "{url}{prefix}/api/{endpoint}" } },
}));

import createUnifiProxyHandler from "./unifi";

function makeHandler(widget) {
  return createUnifiProxyHandler({
    proxyName: "testUnifi",
    resolveWidget: vi.fn(async () => widget),
    resolveRequestContext: vi.fn(async () => ({ prefix: "/proxy/network", headers: { "X-API-KEY": "k" } })),
  });
}

describe("utils/proxy/handlers/unifi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache._reset();
  });

  it("makes a GET request without a body by default", async () => {
    httpProxy.mockResolvedValueOnce([200, "application/json", Buffer.from("data"), {}]);
    const handler = makeHandler({ type: "unifi", url: "http://unifi", key: "k" });
    const res = createMockRes();

    await handler({ query: { service: "svc", endpoint: "stat/sites" } }, res);

    expect(httpProxy.mock.calls[0][0].toString()).toBe("http://unifi/proxy/network/api/stat/sites");
    expect(httpProxy.mock.calls[0][1]).toEqual({ method: "GET", headers: { "X-API-KEY": "k" } });
    expect(res.headers["Content-Type"]).toBe("application/json");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(Buffer.from("data"));
  });

  it("POSTs a JSON body when req.unifiRequest.body is set", async () => {
    httpProxy.mockResolvedValueOnce([200, "application/json", Buffer.from("{}"), {}]);
    const handler = makeHandler({ type: "unifi", url: "http://unifi", key: "k" });
    const res = createMockRes();

    await handler(
      {
        query: { service: "svc", endpoint: "s/default/stat/report/hourly.site" },
        unifiRequest: { body: { attrs: ["time"], start: 1, end: 2 } },
      },
      res,
    );

    expect(httpProxy.mock.calls[0][1]).toEqual({
      method: "POST",
      headers: { "X-API-KEY": "k", "Content-Type": "application/json" },
      body: JSON.stringify({ attrs: ["time"], start: 1, end: 2 }),
    });
    expect(cookieJar.setCookieHeader).toHaveBeenCalledWith(expect.any(URL), httpProxy.mock.calls[0][1]);
    expect(res.statusCode).toBe(200);
  });

  it("honours an explicit method on req.unifiRequest", async () => {
    httpProxy.mockResolvedValueOnce([200, "application/json", Buffer.from("{}"), {}]);
    const handler = makeHandler({ type: "unifi", url: "http://unifi", key: "k" });

    await handler(
      { query: { service: "svc", endpoint: "cmd/stamgr" }, unifiRequest: { method: "PUT", body: { cmd: "x" } } },
      createMockRes(),
    );

    expect(httpProxy.mock.calls[0][1].method).toBe("PUT");
  });

  it("returns an error response for non-200 statuses", async () => {
    httpProxy.mockResolvedValueOnce([500, "application/json", Buffer.from("boom"), {}]);
    const handler = makeHandler({ type: "unifi", url: "http://unifi", key: "k" });
    const res = createMockRes();

    await handler({ query: { service: "svc", endpoint: "self" } }, res);

    expect(res.statusCode).toBe(500);
    expect(res.body.error.message).toBe("HTTP Error 500");
  });

  it("returns 400 without a widget and 403 when the widget type has no api", async () => {
    const noWidget = createMockRes();
    await makeHandler(null)({ query: { service: "svc", endpoint: "self" } }, noWidget);
    expect(noWidget.statusCode).toBe(400);

    const noApi = createMockRes();
    await makeHandler({ type: "other", url: "http://x" })({ query: { service: "svc", endpoint: "self" } }, noApi);
    expect(noApi.statusCode).toBe(403);
    expect(httpProxy).not.toHaveBeenCalled();
  });
});
