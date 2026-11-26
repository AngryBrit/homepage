// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useSWR } = vi.hoisted(() => ({ useSWR: vi.fn() }));
vi.mock("swr", () => ({ default: useSWR }));

import useServiceHealth from "./use-service-health";

// responses keyed by the first path segment of the SWR key: ping, siteMonitor, docker
let responses = {};

function mockResponses(next) {
  responses = next;
}

describe("dashboard/use-service-health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    responses = {};
    useSWR.mockImplementation((key) => {
      if (!key) return { data: undefined, error: undefined };
      if (key.startsWith("/api/ping")) return responses.ping ?? {};
      if (key.startsWith("/api/siteMonitor")) return responses.monitor ?? {};
      if (key.startsWith("/api/docker/statuses")) return responses.docker ?? {};
      return {};
    });
  });

  it("is unconfigured and unknown without checks, and makes no requests", () => {
    const { result } = renderHook(() => useServiceHealth({ name: "Plain" }, "Group"));

    expect(useSWR.mock.calls.map(([key]) => key)).toEqual([null, null, null]);
    expect(result.current).toMatchObject({ configured: false, status: "unknown", message: "", uptime: null });
  });

  it("builds the SWR keys from the service", () => {
    renderHook(() =>
      useServiceHealth(
        { name: "My App", ping: "host", siteMonitor: "http://x", container: "app", server: "my server" },
        "Media & More",
      ),
    );

    const keys = useSWR.mock.calls.slice(0, 3).map(([key]) => key);
    expect(keys).toEqual([
      "/api/ping?groupName=Media+%26+More&serviceName=My+App",
      "/api/siteMonitor?groupName=Media+%26+More&serviceName=My+App",
      "/api/docker/statuses?server=my%20server",
    ]);
  });

  it("is online with latency when ping answers", () => {
    mockResponses({ ping: { data: { alive: true, time: "12.5" } } });
    const { result } = renderHook(() => useServiceHealth({ name: "A", ping: "host" }, "G"));

    expect(result.current).toMatchObject({ configured: true, status: "online", latency: 12.5, message: "" });
  });

  it("is offline when ping fails or the host is down", () => {
    mockResponses({ ping: { data: { alive: false } } });
    const down = renderHook(() => useServiceHealth({ name: "A", ping: "host" }, "G"));
    expect(down.result.current).toMatchObject({ status: "offline", message: "Host not responding to ping" });

    mockResponses({ ping: { error: new Error("x") } });
    const failed = renderHook(() => useServiceHealth({ name: "A", ping: "host" }, "G"));
    expect(failed.result.current).toMatchObject({ status: "offline", message: "Ping failed" });
  });

  it("uses the site monitor status and latency", () => {
    mockResponses({ monitor: { data: { status: 200, latency: 40 } } });
    const okResult = renderHook(() => useServiceHealth({ name: "A", siteMonitor: "http://x" }, "G"));
    expect(okResult.result.current).toMatchObject({ status: "online", httpStatus: 200, latency: 40, uptime: 100 });

    mockResponses({ monitor: { data: { status: 503, latency: 5 } } });
    const bad = renderHook(() => useServiceHealth({ name: "A", siteMonitor: "http://x" }, "G"));
    expect(bad.result.current).toMatchObject({ status: "offline", message: "HTTP 503", httpStatus: 503 });

    mockResponses({ monitor: { data: { error: "timeout" } } });
    const errored = renderHook(() => useServiceHealth({ name: "A", siteMonitor: "http://x" }, "G"));
    expect(errored.result.current).toMatchObject({ status: "offline", message: "HTTP check failed", uptime: 0 });
  });

  it("tracks uptime across site monitor checks", () => {
    mockResponses({ monitor: { data: { status: 200, latency: 1 } } });
    const { result, rerender } = renderHook(() => useServiceHealth({ name: "A", siteMonitor: "http://x" }, "G"));
    expect(result.current.uptime).toBe(100);

    mockResponses({ monitor: { data: { status: 500, latency: 1 } } });
    rerender();
    expect(result.current.uptime).toBe(50);
  });

  it("checks the container state", () => {
    const service = { name: "A", container: "app", server: "local" };

    mockResponses({ docker: { data: { statuses: { app: { status: "running", health: "healthy" } } } } });
    expect(renderHook(() => useServiceHealth(service, "G")).result.current).toMatchObject({
      status: "online",
      containerState: "running",
    });

    mockResponses({ docker: { data: { statuses: { app: { status: "running", health: "unhealthy" } } } } });
    expect(renderHook(() => useServiceHealth(service, "G")).result.current).toMatchObject({
      status: "attention",
      message: "Container unhealthy",
    });

    mockResponses({ docker: { data: { statuses: { app: { status: "exited" } } } } });
    expect(renderHook(() => useServiceHealth(service, "G")).result.current).toMatchObject({
      status: "offline",
      message: "Container exited",
    });

    mockResponses({ docker: { data: { statuses: {} } } });
    expect(renderHook(() => useServiceHealth(service, "G")).result.current).toMatchObject({
      status: "offline",
      message: "Container not found",
      containerState: "not found",
    });

    mockResponses({ docker: { data: { error: "socket" } } });
    expect(renderHook(() => useServiceHealth(service, "G")).result.current).toMatchObject({
      status: "attention",
      message: "Docker status unavailable",
    });
  });

  it("combines problems with offline winning", () => {
    mockResponses({
      ping: { data: { alive: false } },
      docker: { data: { statuses: { app: { status: "running", health: "unhealthy" } } } },
    });
    const { result } = renderHook(() => useServiceHealth({ name: "A", ping: "h", container: "app" }, "G"));

    expect(result.current.status).toBe("offline");
    expect(result.current.message).toBe("Host not responding to ping · Container unhealthy");
  });
});
