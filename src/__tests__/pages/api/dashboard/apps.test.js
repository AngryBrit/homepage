import { beforeEach, describe, expect, it, vi } from "vitest";

import createMockRes from "test-utils/create-mock-res";

const { getDockerApps, logger } = vi.hoisted(() => ({
  getDockerApps: vi.fn(),
  logger: { error: vi.fn() },
}));

vi.mock("utils/docker/apps", () => ({ getDockerApps }));
vi.mock("utils/auth", () => ({ withAuth: (handler) => handler }));
vi.mock("utils/logger", () => ({ default: () => logger }));

import handler from "pages/api/dashboard/apps";

describe("pages/api/dashboard/apps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the apps for the requested server", async () => {
    const payload = { host: { cpus: 4, memory: 8e9 }, apps: [{ name: "plex", state: "running" }] };
    getDockerApps.mockResolvedValue(payload);
    const res = createMockRes();

    await handler({ query: { server: "local" } }, res);

    expect(getDockerApps).toHaveBeenCalledWith("local");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(payload);
  });

  it("ignores a non-string server parameter", async () => {
    getDockerApps.mockResolvedValue({ host: {}, apps: [] });
    const res = createMockRes();

    await handler({ query: { server: ["a", "b"] } }, res);

    expect(getDockerApps).toHaveBeenCalledWith(undefined);
    expect(res.statusCode).toBe(200);
  });

  it("returns 500 when the lookup reports an error", async () => {
    getDockerApps.mockResolvedValue({ error: "query failed" });
    const res = createMockRes();

    await handler({ query: {} }, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "query failed" });
  });

  it("logs and returns 500 when the lookup throws", async () => {
    getDockerApps.mockRejectedValue(new Error("boom"));
    const res = createMockRes();

    await handler({ query: { server: "local" } }, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: { message: "boom" } });
    expect(logger.error).toHaveBeenCalled();
  });
});
