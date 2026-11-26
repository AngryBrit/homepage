import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import createMockRes from "test-utils/create-mock-res";

const { httpProxy, getServiceWidget, getPrivateWidgetOptions, cache, cookieJar, logger } = vi.hoisted(() => {
  const store = new Map();
  return {
    httpProxy: vi.fn(),
    getServiceWidget: vi.fn(),
    getPrivateWidgetOptions: vi.fn(),
    cache: {
      get: vi.fn((k) => (store.has(k) ? store.get(k) : null)),
      put: vi.fn((k, v) => store.set(k, v)),
      del: vi.fn((k) => store.delete(k)),
      _reset: () => store.clear(),
    },
    cookieJar: {
      addCookieToJar: vi.fn(),
      setCookieHeader: vi.fn(),
    },
    logger: { debug: vi.fn(), error: vi.fn() },
  };
});

vi.mock("memory-cache", () => ({
  default: cache,
  ...cache,
}));
vi.mock("utils/logger", () => ({
  default: () => logger,
}));
vi.mock("utils/config/service-helpers", () => ({
  default: getServiceWidget,
}));
vi.mock("utils/config/widget-helpers", () => ({
  getPrivateWidgetOptions,
}));
vi.mock("utils/proxy/http", () => ({
  httpProxy,
}));
vi.mock("utils/proxy/cookie-jar", () => cookieJar);
vi.mock("widgets/widgets", () => ({
  default: {
    unifi: {
      api: "{url}{prefix}/api/{endpoint}",
    },
  },
}));

import unifiProxyHandler, { buildTraffic, rankClients } from "./proxy";

const NOW = Date.UTC(2026, 10, 26, 12, 0, 0);
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const ok = (value) => [200, "application/json", Buffer.from(JSON.stringify(value)), {}];
const sitesResponse = ok({
  data: [
    { name: "default", desc: "Default" },
    { name: "abc123", desc: "Office" },
  ],
});

describe("widgets/unifi/proxy buildTraffic", () => {
  it("converts bytes per interval to Mbps, sorts by time and drops rows without time", () => {
    const rows = [
      { time: 2000, "wan-rx_bytes": 450000000, "wan-tx_bytes": 45000000 },
      { "wan-rx_bytes": 1 },
      null,
      { time: 1000, "wan-rx_bytes": "bad", "wan-tx_bytes": 3600 * 125000 },
    ];

    expect(buildTraffic(rows, 3600)).toEqual([
      { time: 1000, down: 0, up: 1 },
      { time: 2000, down: 1, up: 0.1 },
    ]);
  });

  it("handles missing rows", () => {
    expect(buildTraffic(undefined, 300)).toEqual([]);
  });
});

describe("widgets/unifi/proxy rankClients", () => {
  const stations = [
    { mac: "aa", name: "Laptop", hostname: "laptop-host", is_wired: false, rx_bytes: 10, tx_bytes: 5 },
    { mac: "bb", hostname: "nas", is_wired: true, "wired-rx_bytes": 300, rx_bytes: 100, "wired-tx_bytes": 1 },
    { mac: "cc", oui: "Apple", is_wired: false, rx_bytes: 50, tx_bytes: 50 },
    { mac: "dd", is_wired: false },
  ];

  it("ranks by 24h report totals when usage is available", () => {
    const usage = [
      { user: "aa", rx_bytes: 100, tx_bytes: 50 },
      { user: "aa", rx_bytes: 100, tx_bytes: 0 },
      { mac: "cc", rx_bytes: "400", tx_bytes: 0 },
      { user: "ee", rx_bytes: 10, tx_bytes: 10 },
      { user: "dd", rx_bytes: 0, tx_bytes: 0 },
      { rx_bytes: 999 },
    ];

    expect(rankClients(stations, usage)).toEqual({
      window: "24h",
      wired: 1,
      wireless: 3,
      clients: [
        { name: "Apple", bytes: 400 },
        { name: "Laptop", bytes: 250 },
        { name: "ee", bytes: 20 },
      ],
    });
  });

  it("falls back to session totals and prefers name > hostname > oui > mac", () => {
    const result = rankClients(stations, []);

    expect(result.window).toBe("session");
    expect(result.clients).toEqual([
      { name: "nas", bytes: 301 },
      { name: "Apple", bytes: 100 },
      { name: "Laptop", bytes: 15 },
    ]);
    expect(rankClients([{ mac: "ff", rx_bytes: 1 }], undefined).clients).toEqual([{ name: "ff", bytes: 1 }]);
  });

  it("keeps only the top 10 clients", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ mac: `m${i}`, name: `c${i}`, rx_bytes: i + 1 }));
    const result = rankClients(many, null);

    expect(result.clients).toHaveLength(10);
    expect(result.clients[0]).toEqual({ name: "c11", bytes: 12 });
    expect(result.clients[9]).toEqual({ name: "c2", bytes: 3 });
  });
});

describe("widgets/unifi/proxy dashboard endpoints", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    cache._reset();
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    getServiceWidget.mockImplementation(async () => ({ type: "unifi", key: "secret", url: "http://unifi" }));
  });

  const request = (endpoint) => ({ query: { group: "g", service: "svc", index: "0", endpoint } });
  const callUrl = (i) => httpProxy.mock.calls[i][0].toString();
  const callBody = (i) => JSON.parse(httpProxy.mock.calls[i][1].body);

  it("builds 24h traffic from hourly and 5-minute reports", async () => {
    httpProxy
      .mockResolvedValueOnce(sitesResponse)
      .mockResolvedValueOnce(
        ok({
          data: [
            { time: 2, "wan-rx_bytes": 450000000, "wan-tx_bytes": 45000000 },
            { time: 1, "wan-rx_bytes": 0, "wan-tx_bytes": 0 },
          ],
        }),
      )
      .mockResolvedValueOnce(ok({ data: [{ time: 1, "wan-rx_bytes": 37500000, "wan-tx_bytes": 3750000 }] }));
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/traffic?range=24h"), res);

    expect(httpProxy).toHaveBeenCalledTimes(3);
    expect(callUrl(0)).toBe("http://unifi/proxy/network/api/stat/sites");
    expect(httpProxy.mock.calls[0][1].method).toBe("GET");
    expect(callUrl(1)).toBe("http://unifi/proxy/network/api/s/default/stat/report/hourly.site");
    expect(httpProxy.mock.calls[1][1].method).toBe("POST");
    expect(httpProxy.mock.calls[1][1].headers["Content-Type"]).toBe("application/json");
    expect(callBody(1)).toEqual({ attrs: ["time", "wan-rx_bytes", "wan-tx_bytes"], start: NOW - DAY, end: NOW });
    expect(callUrl(2)).toBe("http://unifi/proxy/network/api/s/default/stat/report/5minutes.site");
    expect(callBody(2)).toEqual({ attrs: ["time", "wan-rx_bytes", "wan-tx_bytes"], start: NOW - DAY, end: NOW });

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      range: "24h",
      interval: 3600,
      points: [
        { time: 1, down: 0, up: 0 },
        { time: 2, down: 1, up: 0.1 },
      ],
      peak: { down: 1, up: 0.1 },
      peakWindow: "5min",
    });
  });

  it("builds 7d traffic from daily reports and falls back to the main points when the fine report fails", async () => {
    getServiceWidget.mockImplementation(async () => ({
      type: "unifi",
      key: "secret",
      url: "http://unifi",
      site: "Office",
    }));
    httpProxy
      .mockResolvedValueOnce(sitesResponse)
      .mockResolvedValueOnce(ok({ data: [{ time: 5, "wan-rx_bytes": 86400 * 125000, "wan-tx_bytes": 0 }] }))
      .mockResolvedValueOnce([500, "application/json", Buffer.from("boom"), {}]);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/traffic?range=7d"), res);

    expect(callUrl(1)).toBe("http://unifi/proxy/network/api/s/abc123/stat/report/daily.site");
    expect(callBody(1)).toMatchObject({ start: NOW - 7 * DAY, end: NOW });
    expect(callUrl(2)).toBe("http://unifi/proxy/network/api/s/abc123/stat/report/hourly.site");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      range: "7d",
      interval: 86400,
      points: [{ time: 5, down: 1, up: 0 }],
      peak: { down: 1, up: 0 },
      peakWindow: "daily",
    });
  });

  it("defaults to 24h when the range is missing or unknown", async () => {
    httpProxy.mockResolvedValueOnce(sitesResponse).mockResolvedValue(ok({ data: [] }));
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/traffic?range=1y"), res);

    expect(callUrl(1)).toContain("/stat/report/hourly.site");
    expect(res.body).toMatchObject({ range: "24h", points: [], peak: { down: 0, up: 0 }, peakWindow: "hourly" });
  });

  it("passes through an error from the main traffic report", async () => {
    httpProxy
      .mockResolvedValueOnce(sitesResponse)
      .mockResolvedValueOnce([400, "application/json", Buffer.from("x"), {}]);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/traffic"), res);

    expect(httpProxy).toHaveBeenCalledTimes(2);
    expect(res.statusCode).toBe(400);
    expect(res.body.error.message).toBe("HTTP Error 400");
  });

  it("ranks clients using the 24h per-client report", async () => {
    httpProxy
      .mockResolvedValueOnce(sitesResponse)
      .mockResolvedValueOnce(
        ok({
          data: [
            { mac: "aa", name: "Laptop", rx_bytes: 1 },
            { mac: "bb", hostname: "nas", is_wired: true },
            { hostname: "no-mac" },
          ],
        }),
      )
      .mockResolvedValueOnce(
        ok({
          data: [
            { user: "aa", rx_bytes: 100, tx_bytes: 10 },
            { user: "bb", rx_bytes: 500, tx_bytes: 0 },
          ],
        }),
      );
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/clients"), res);

    expect(callUrl(1)).toBe("http://unifi/proxy/network/api/s/default/stat/sta");
    expect(httpProxy.mock.calls[1][1].method).toBe("GET");
    expect(httpProxy.mock.calls[1][1].body).toBeUndefined();
    expect(callUrl(2)).toBe("http://unifi/proxy/network/api/s/default/stat/report/hourly.user");
    expect(callBody(2)).toEqual({
      attrs: ["time", "rx_bytes", "tx_bytes"],
      start: NOW - DAY,
      end: NOW,
      macs: ["aa", "bb"],
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      window: "24h",
      wired: 1,
      wireless: 2,
      clients: [
        { name: "nas", bytes: 500 },
        { name: "Laptop", bytes: 110 },
      ],
    });
  });

  it("uses session totals when the per-client report is unavailable", async () => {
    httpProxy
      .mockResolvedValueOnce(sitesResponse)
      .mockResolvedValueOnce(ok({ data: [{ mac: "aa", name: "Laptop", rx_bytes: 7, tx_bytes: 3 }] }))
      .mockResolvedValueOnce([404, "application/json", Buffer.from("no"), {}]);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/clients"), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ window: "session", wired: 0, wireless: 1, clients: [{ name: "Laptop", bytes: 10 }] });
  });

  it("skips the per-client report when there are no stations", async () => {
    httpProxy.mockResolvedValueOnce(sitesResponse).mockResolvedValueOnce(ok({ data: [] }));
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/clients"), res);

    expect(httpProxy).toHaveBeenCalledTimes(2);
    expect(res.body).toEqual({ window: "session", wired: 0, wireless: 0, clients: [] });
  });

  it("passes through a station list error", async () => {
    httpProxy.mockResolvedValueOnce(sitesResponse).mockResolvedValueOnce([503, "text/plain", Buffer.from("x"), {}]);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/clients"), res);

    expect(res.statusCode).toBe(503);
    expect(res.body.error.message).toBe("HTTP Error 503");
  });

  it("returns 403 for an unknown dashboard path", async () => {
    httpProxy.mockResolvedValueOnce(sitesResponse);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/nope"), res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "Unsupported service endpoint" });
  });

  it("returns 404 when the configured site does not exist", async () => {
    getServiceWidget.mockImplementation(async () => ({
      type: "unifi",
      key: "secret",
      url: "http://unifi",
      site: "Missing",
    }));
    httpProxy.mockResolvedValueOnce(sitesResponse);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/clients"), res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: { message: "Site 'Missing' not found" } });
  });

  it("passes through a stat/sites error without logging in when using an API key", async () => {
    httpProxy.mockResolvedValueOnce([401, "application/json", Buffer.from("denied"), {}]);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/traffic"), res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(401);
    expect(res.body.error.message).toBe("HTTP Error 401");
  });

  it("returns 400 when the widget cannot be resolved", async () => {
    getServiceWidget.mockResolvedValue(null);
    const res = createMockRes();

    await unifiProxyHandler(request("dashboard/clients"), res);

    expect(httpProxy).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
  });
});

describe("widgets/unifi/proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache._reset();
  });

  it("auto-detects prefix, logs in on 401, and retries the request", async () => {
    getServiceWidget.mockResolvedValue({
      type: "unifi",
      url: "http://unifi",
      username: "u",
      password: "p",
    });

    httpProxy
      // autodetect call -> csrf header indicates udmp prefix
      .mockResolvedValueOnce([200, "text/html", Buffer.from(""), { "x-csrf-token": "csrf" }])
      // initial api call -> unauthorized
      .mockResolvedValueOnce([401, "application/json", Buffer.from("nope"), { "x-csrf-token": "csrf2" }])
      // login -> ok
      .mockResolvedValueOnce([
        200,
        "application/json",
        Buffer.from(JSON.stringify({ meta: { rc: "ok" } })),
        { "set-cookie": ["sid=1"] },
      ])
      // retry api call -> ok
      .mockResolvedValueOnce([200, "application/json", Buffer.from("data"), {}]);

    const req = { query: { group: "g", service: "svc", endpoint: "self", index: "0" } };
    const res = createMockRes();

    await unifiProxyHandler(req, res);

    expect(httpProxy).toHaveBeenCalledTimes(4);
    expect(httpProxy.mock.calls[1][0].toString()).toContain("/proxy/network/api/self");
    expect(cookieJar.addCookieToJar).toHaveBeenCalled();
    expect(cookieJar.setCookieHeader).toHaveBeenLastCalledWith(expect.any(URL), expect.any(Object), {
      overwrite: true,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(Buffer.from("data"));
  });

  it("uses unifi_console private widget config for the info widget path", async () => {
    getPrivateWidgetOptions.mockResolvedValue({
      url: "http://console",
      username: "u",
      password: "p",
    });

    httpProxy
      .mockResolvedValueOnce([200, "text/html", Buffer.from(""), { "x-csrf-token": "csrf" }])
      .mockResolvedValueOnce([200, "application/json", Buffer.from("data"), {}]);

    const req = {
      query: {
        group: "unifi_console",
        service: "unifi_console",
        endpoint: "self",
        query: JSON.stringify({ index: 2 }),
      },
    };
    const res = createMockRes();

    await unifiProxyHandler(req, res);

    expect(getPrivateWidgetOptions).toHaveBeenCalledWith("unifi_console", 2);
    expect(httpProxy.mock.calls[1][0].toString()).toContain("/proxy/network/api/self");
    expect(res.statusCode).toBe(200);
  });

  it("uses the API key flow without attempting login", async () => {
    getServiceWidget.mockResolvedValue({
      type: "unifi",
      key: "secret",
      url: "http://unifi",
    });

    httpProxy.mockResolvedValueOnce([200, "application/json", Buffer.from("data"), {}]);

    const req = { query: { group: "g", service: "svc", endpoint: "self", index: "0" } };
    const res = createMockRes();

    await unifiProxyHandler(req, res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(httpProxy.mock.calls[0][0].toString()).toContain("/proxy/network/api/self");
    expect(httpProxy.mock.calls[0][1]).toMatchObject({
      headers: {
        Accept: "application/json",
        "X-API-KEY": "secret",
      },
      method: "GET",
    });
    expect(res.statusCode).toBe(200);
  });
});
