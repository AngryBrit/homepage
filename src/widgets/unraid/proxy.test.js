import { beforeEach, describe, expect, it, vi } from "vitest";

import createMockRes from "test-utils/create-mock-res";

const { httpProxy, getServiceWidget, logger } = vi.hoisted(() => ({
  httpProxy: vi.fn(),
  getServiceWidget: vi.fn(),
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("utils/logger", () => ({
  default: () => logger,
}));

vi.mock("utils/config/service-helpers", () => ({
  default: getServiceWidget,
}));

vi.mock("utils/proxy/http", () => ({
  httpProxy,
}));

import unraidProxyHandler, { processDashboardResponse, processDockerResponse } from "./proxy";

const jsonBody = (value) => Buffer.from(JSON.stringify(value));
const sentQuery = (call) => JSON.parse(call[1].body).query;

const dashboardData = {
  array: {
    state: "STARTED",
    capacity: { kilobytes: { free: "300", total: "1000", used: "700" } },
    caches: [
      { name: "cache", fsType: "btrfs", fsSize: 200, fsFree: 50, fsUsed: 150, status: "DISK_OK" },
      { name: "unformatted", fsType: null, fsSize: 100, fsFree: 100, fsUsed: 0 },
    ],
    disks: [
      { status: "DISK_OK", numErrors: 0 },
      { status: "DISK_DSBL", numErrors: "3" },
      { status: "DISK_NP", numErrors: null },
      { status: "DISK_NEW", numErrors: 1 },
      { status: null, numErrors: 2 },
    ],
  },
  info: {
    cpu: { brand: "Ryzen 9 5900X", manufacturer: "AMD", cores: 12, threads: "24" },
    os: { uptime: "2026-11-01T00:00:00.000Z", hostname: "tower" },
  },
  metrics: {
    cpu: { percentTotal: 12.5 },
    memory: { total: 1000, active: 250, available: 750, percentTotal: 99 },
  },
  notifications: {
    overview: { unread: { info: 1, warning: 2, alert: 1, total: 4 } },
    list: [
      {
        id: "n1",
        title: "Array",
        subject: "Disk 2 disabled",
        description: "Check the cable",
        importance: "ALERT",
        timestamp: "2026-11-20T10:00:00Z",
        extra: "dropped",
      },
    ],
  },
};

describe("widgets/unraid/proxy processDashboardResponse", () => {
  it("converts KiB to bytes and works out percentages", () => {
    const result = processDashboardResponse(dashboardData);

    expect(result.arrayState).toBe("STARTED");
    expect(result.array).toEqual({ used: 700 * 1024, total: 1000 * 1024, free: 300 * 1024, percent: 70 });
    expect(result.pools).toEqual([
      { name: "cache", status: "DISK_OK", used: 150 * 1024, total: 200 * 1024, free: 50 * 1024, percent: 75 },
    ]);
    expect(result.diskErrors).toBe(6);
    expect(result.disksWithProblems).toBe(1);
  });

  it("joins cpu manufacturer and brand and derives memory percent from active / total", () => {
    const result = processDashboardResponse(dashboardData);

    expect(result.cpu).toEqual({ percent: 12.5, brand: "AMD Ryzen 9 5900X", cores: 12, threads: 24 });
    expect(result.memory).toEqual({ total: 1000, used: 250, percent: 25 });
    expect(result.bootTime).toBe("2026-11-01T00:00:00.000Z");
    expect(result.hostname).toBe("tower");
  });

  it("maps notifications to the fields the card uses", () => {
    const result = processDashboardResponse(dashboardData);

    expect(result.notifications.unread).toEqual({ info: 1, warning: 2, alert: 1, total: 4 });
    expect(result.notifications.items).toEqual([
      {
        id: "n1",
        title: "Array",
        subject: "Disk 2 disabled",
        description: "Check the cable",
        importance: "ALERT",
        timestamp: "2026-11-20T10:00:00Z",
      },
    ]);
  });

  it("falls back to percentTotal and nulls when fields are missing", () => {
    const result = processDashboardResponse({
      array: { capacity: { kilobytes: { used: 10, total: 0, free: "n/a" } } },
      metrics: { memory: { percentTotal: 42 } },
    });

    expect(result.arrayState).toBeNull();
    expect(result.array).toEqual({ used: 10 * 1024, total: 0, free: null, percent: null });
    expect(result.pools).toEqual([]);
    expect(result.diskErrors).toBe(0);
    expect(result.disksWithProblems).toBe(0);
    expect(result.cpu).toEqual({ percent: null, brand: null, cores: null, threads: null });
    expect(result.memory).toEqual({ total: null, used: null, percent: 42 });
    expect(result.notifications).toEqual({ unread: null, items: [] });
  });
});

describe("widgets/unraid/proxy processDockerResponse", () => {
  it("strips leading slashes, lowercases state and keeps update flags only when supported", () => {
    const data = {
      docker: {
        containers: [
          {
            names: ["/plex"],
            image: "plex:latest",
            state: "RUNNING",
            status: "Up",
            autoStart: true,
            isUpdateAvailable: true,
          },
          { names: [], state: null },
        ],
      },
    };

    expect(processDockerResponse(data, true).containers).toEqual([
      { name: "plex", image: "plex:latest", state: "running", status: "Up", autoStart: true, updateAvailable: true },
      { name: "", image: null, state: null, status: null, autoStart: null, updateAvailable: null },
    ]);
    expect(processDockerResponse(data, false).containers[0].updateAvailable).toBeNull();
    expect(processDockerResponse({}, false)).toEqual({ updatesSupported: false, containers: [] });
  });
});

describe("widgets/unraid/proxy dashboard endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getServiceWidget.mockResolvedValue({ url: "http://unraid", key: "k" });
  });

  const request = (endpoint) => ({ query: { group: "g", service: "svc", index: "0", endpoint } });

  it("returns processed dashboard data from the extended query", async () => {
    httpProxy.mockResolvedValueOnce([200, "application/json", jsonBody({ data: dashboardData })]);
    const res = createMockRes();

    await unraidProxyHandler(request("dashboard"), res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(httpProxy.mock.calls[0][0].toString()).toBe("http://unraid/graphql");
    expect(httpProxy.mock.calls[0][1]).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": "k" },
    });
    expect(sentQuery(httpProxy.mock.calls[0])).toContain("disks { status numErrors }");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(processDashboardResponse(dashboardData));
  });

  it("still returns data when the query reports partial errors", async () => {
    httpProxy.mockResolvedValueOnce([
      200,
      "application/json",
      jsonBody({ data: dashboardData, errors: [{ message: "forbidden field" }] }),
    ]);
    const res = createMockRes();

    await unraidProxyHandler(request("dashboard"), res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining("returned errors"), expect.anything());
  });

  it("falls back to the classic query when the extended one is rejected", async () => {
    httpProxy
      .mockResolvedValueOnce([400, "application/json", Buffer.from("Cannot query field info")])
      .mockResolvedValueOnce([
        200,
        "application/json",
        jsonBody({
          data: {
            array: { state: "STARTED", capacity: { kilobytes: { free: 1, used: 3, total: 4 } }, caches: [] },
            metrics: { memory: { active: 10, available: 90, percentTotal: 10 }, cpu: { percentTotal: 5 } },
            notifications: { overview: { unread: { total: 2 } } },
          },
        }),
      ]);
    const res = createMockRes();

    await unraidProxyHandler(request("dashboard"), res);

    expect(httpProxy).toHaveBeenCalledTimes(2);
    expect(sentQuery(httpProxy.mock.calls[0])).toContain("info {");
    expect(sentQuery(httpProxy.mock.calls[1])).not.toContain("info {");
    expect(res.statusCode).toBe(200);
    expect(res.body.array).toEqual({ used: 3 * 1024, total: 4 * 1024, free: 1024, percent: 75 });
    expect(res.body.memory).toEqual({ total: null, used: 10, percent: 10 });
    expect(res.body.cpu.percent).toBe(5);
    expect(res.body.notifications).toEqual({ unread: { total: 2 }, items: [] });
  });

  it.each([401, 403])("does not retry on HTTP %d", async (status) => {
    httpProxy.mockResolvedValueOnce([status, "application/json", Buffer.from("denied")]);
    const res = createMockRes();

    await unraidProxyHandler(request("dashboard"), res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(status);
    expect(res.body).toEqual({ error: { message: "Error calling Unraid API.", data: Buffer.from("denied") } });
  });

  it("returns 500 when both queries return 200 without array data", async () => {
    httpProxy
      .mockResolvedValueOnce([200, "application/json", jsonBody({ data: null, errors: [{ message: "x" }] })])
      .mockResolvedValueOnce([200, "application/json", Buffer.from("not-json")]);
    const res = createMockRes();

    await unraidProxyHandler(request("dashboard"), res);

    expect(httpProxy).toHaveBeenCalledTimes(2);
    expect(res.statusCode).toBe(500);
    expect(res.body.error.message).toBe("Error calling Unraid API.");
    expect(logger.error).toHaveBeenCalled();
  });

  it("returns docker containers with update flags when supported", async () => {
    httpProxy.mockResolvedValueOnce([
      200,
      "application/json",
      jsonBody({
        data: {
          docker: {
            containers: [
              {
                names: ["/sonarr"],
                image: "lscr.io/linuxserver/sonarr",
                state: "RUNNING",
                status: "Up 2 days",
                autoStart: true,
                isUpdateAvailable: true,
              },
            ],
          },
        },
      }),
    ]);
    const res = createMockRes();

    await unraidProxyHandler(request("docker"), res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(sentQuery(httpProxy.mock.calls[0])).toContain("isUpdateAvailable");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      updatesSupported: true,
      containers: [
        {
          name: "sonarr",
          image: "lscr.io/linuxserver/sonarr",
          state: "running",
          status: "Up 2 days",
          autoStart: true,
          updateAvailable: true,
        },
      ],
    });
  });

  it("retries the docker query without isUpdateAvailable on older APIs", async () => {
    httpProxy
      .mockResolvedValueOnce([200, "application/json", jsonBody({ errors: [{ message: "Cannot query field" }] })])
      .mockResolvedValueOnce([
        200,
        "application/json",
        jsonBody({ data: { docker: { containers: [{ names: ["/plex"], state: "EXITED", autoStart: false }] } } }),
      ]);
    const res = createMockRes();

    await unraidProxyHandler(request("docker"), res);

    expect(httpProxy).toHaveBeenCalledTimes(2);
    expect(sentQuery(httpProxy.mock.calls[1])).not.toContain("isUpdateAvailable");
    expect(res.statusCode).toBe(200);
    expect(res.body.updatesSupported).toBe(false);
    expect(res.body.containers).toEqual([
      { name: "plex", image: null, state: "exited", status: null, autoStart: false, updateAvailable: null },
    ]);
  });

  it("returns an error when both docker queries fail", async () => {
    httpProxy
      .mockResolvedValueOnce([400, "application/json", Buffer.from("bad")])
      .mockResolvedValueOnce([502, "text/plain", Buffer.from("gateway")]);
    const res = createMockRes();

    await unraidProxyHandler(request("docker"), res);

    expect(httpProxy).toHaveBeenCalledTimes(2);
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({ error: { message: "Error calling Unraid API.", data: Buffer.from("gateway") } });
  });

  it("does not retry the docker query on HTTP 401", async () => {
    httpProxy.mockResolvedValueOnce([401, "application/json", Buffer.from("denied")]);
    const res = createMockRes();

    await unraidProxyHandler(request("docker"), res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(401);
  });
});

describe("widgets/unraid/proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls the Unraid GraphQL endpoint and returns a flattened response", async () => {
    getServiceWidget.mockResolvedValue({ url: "http://unraid", key: "k" });

    httpProxy.mockResolvedValueOnce([
      200,
      "application/json",
      Buffer.from(
        JSON.stringify({
          data: {
            metrics: { memory: { active: 10, available: 90, percentTotal: 10 }, cpu: { percentTotal: 5 } },
            notifications: { overview: { unread: { total: 2 } } },
            array: {
              state: "STARTED",
              capacity: { kilobytes: { free: 10, used: 20, total: 40 } },
              caches: [{ name: "cache", fsType: "btrfs", fsSize: 100, fsFree: 25, fsUsed: 75 }],
            },
          },
        }),
      ),
    ]);

    const req = { query: { group: "g", service: "svc", index: "0" } };
    const res = createMockRes();

    await unraidProxyHandler(req, res);

    expect(httpProxy).toHaveBeenCalledTimes(1);
    expect(httpProxy.mock.calls[0][0].toString()).toBe("http://unraid/graphql");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(
      expect.objectContaining({
        memoryUsedPercent: 10,
        cpuPercent: 5,
        unreadNotifications: 2,
        arrayState: "STARTED",
      }),
    );
    expect(res.body.caches.cache.fsUsedPercent).toBe(75);
  });

  it("returns 500 when the response cannot be processed", async () => {
    getServiceWidget.mockResolvedValue({ url: "http://unraid", key: "k" });
    httpProxy.mockResolvedValueOnce([200, "application/json", Buffer.from("not-json")]);

    const req = { query: { group: "g", service: "svc", index: "0" } };
    const res = createMockRes();

    await unraidProxyHandler(req, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual(expect.objectContaining({ error: expect.any(String) }));
  });
});
