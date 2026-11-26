import { beforeEach, describe, expect, it, vi } from "vitest";

const { state, DockerCtor, getDockerArguments } = vi.hoisted(() => {
  const state = { docker: null, containers: [], statsById: {}, info: null };

  function DockerCtor(conn) {
    state.conn = conn;
    return state.docker;
  }

  return {
    state,
    DockerCtor,
    getDockerArguments: vi.fn(),
  };
});

vi.mock("dockerode", () => ({ default: DockerCtor }));
vi.mock("utils/config/docker", () => ({ default: getDockerArguments }));

import { getDockerApps, hostCpuPercent, imageVersion, rate } from "./apps";

describe("utils/docker/apps hostCpuPercent", () => {
  it("returns the share of the whole host rounded to one decimal", () => {
    expect(
      hostCpuPercent({
        cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 2000 },
        precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
      }),
    ).toBe(10);
    expect(
      hostCpuPercent({
        cpu_stats: { cpu_usage: { total_usage: 1 }, system_cpu_usage: 3 },
        precpu_stats: { cpu_usage: { total_usage: 0 }, system_cpu_usage: 0 },
      }),
    ).toBe(33.3);
  });

  it("returns 0 for missing or non-positive deltas", () => {
    expect(hostCpuPercent(undefined)).toBe(0);
    expect(hostCpuPercent({})).toBe(0);
    expect(
      hostCpuPercent({
        cpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
        precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 500 },
      }),
    ).toBe(0);
    expect(
      hostCpuPercent({
        cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 1000 },
        precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
      }),
    ).toBe(0);
  });
});

describe("utils/docker/apps imageVersion", () => {
  it("prefers the OCI version label", () => {
    expect(imageVersion({ Image: "plex:latest", Labels: { "org.opencontainers.image.version": "1.41.0" } })).toBe(
      "1.41.0",
    );
  });

  it("uses the image tag, ignoring registry ports and digests", () => {
    expect(imageVersion({ Image: "lscr.io/linuxserver/sonarr:4.0.9" })).toBe("4.0.9");
    expect(imageVersion({ Image: "registry.local:5000/team/app:2.1" })).toBe("2.1");
    expect(imageVersion({ Image: "nginx:1.27@sha256:abcdef" })).toBe("1.27");
  });

  it("returns latest when there is no tag", () => {
    expect(imageVersion({ Image: "nginx" })).toBe("latest");
    expect(imageVersion({ Image: "registry.local:5000/app" })).toBe("latest");
    expect(imageVersion({ Image: "nginx@sha256:abcdef" })).toBe("latest");
    expect(imageVersion({ Labels: {} })).toBe("latest");
  });

  it("returns null for bare sha256 image ids", () => {
    expect(imageVersion({ Image: "sha256:0123456789abcdef" })).toBeNull();
  });
});

describe("utils/docker/apps rate", () => {
  it("returns nulls for the first sample and a per-second rate after that", () => {
    expect(rate("rate-a", 1000, 500, 10_000)).toEqual({ rxRate: null, txRate: null });
    expect(rate("rate-a", 3000, 1500, 12_000)).toEqual({ rxRate: 1000, txRate: 500 });
    expect(rate("rate-a", 3000, 1500, 14_000)).toEqual({ rxRate: 0, txRate: 0 });
  });

  it("returns nulls when a counter goes backwards or time does not advance", () => {
    rate("rate-b", 1000, 1000, 10_000);
    expect(rate("rate-b", 10, 2000, 11_000)).toEqual({ rxRate: null, txRate: null });
    expect(rate("rate-b", 20, 1999, 12_000)).toEqual({ rxRate: null, txRate: null });
    expect(rate("rate-b", 30, 2000, 12_000)).toEqual({ rxRate: null, txRate: null });
    // keeps tracking from the reset sample
    expect(rate("rate-b", 1030, 2000, 13_000)).toEqual({ rxRate: 1000, txRate: 0 });
  });

  it("keeps separate samples per key", () => {
    rate("rate-c", 0, 0, 1000);
    expect(rate("rate-d", 100, 100, 2000)).toEqual({ rxRate: null, txRate: null });
  });
});

describe("utils/docker/apps getDockerApps", () => {
  const rawStats = {
    cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 2000 },
    precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
    memory_stats: { usage: 1000, total_inactive_file: 100 },
    networks: { eth0: { rx_bytes: 10, tx_bytes: 20 } },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    state.containers = [];
    state.statsById = {};
    state.info = { NCPU: 8, MemTotal: 16e9 };
    getDockerArguments.mockReturnValue({ conn: { socketPath: "/var/run/docker.sock" } });
    state.docker = {
      listContainers: vi.fn(async () => state.containers),
      info: vi.fn(async () => {
        if (state.info instanceof Error) throw state.info;
        return state.info;
      }),
      getContainer: vi.fn((id) => ({
        stats: vi.fn(async () => {
          const entry = state.statsById[id];
          if (entry instanceof Error) throw entry;
          return entry;
        }),
      })),
    };
  });

  it("returns every container with stats for running ones", async () => {
    state.containers = [
      {
        Id: "c1",
        Names: ["/plex"],
        State: "running",
        Status: "Up 2 hours",
        Image: "plexinc/pms-docker:1.40",
      },
      { Id: "c2", Names: ["/old"], State: "exited", Status: "Exited (0)", Image: "nginx" },
    ];
    state.statsById.c1 = rawStats;

    const result = await getDockerApps("apps-host-1");

    expect(getDockerArguments).toHaveBeenCalledWith("apps-host-1");
    expect(state.conn).toEqual({ socketPath: "/var/run/docker.sock" });
    expect(state.docker.listContainers).toHaveBeenCalledWith({ all: true });
    expect(state.docker.getContainer).toHaveBeenCalledTimes(1);
    expect(state.docker.getContainer).toHaveBeenCalledWith("c1");
    expect(result).toEqual({
      host: { cpus: 8, memory: 16e9 },
      apps: [
        {
          name: "plex",
          state: "running",
          status: "Up 2 hours",
          image: "plexinc/pms-docker:1.40",
          version: "1.40",
          cpu: 10,
          mem: 900,
          rxRate: null,
          txRate: null,
        },
        { name: "old", state: "exited", status: "Exited (0)", image: "nginx", version: "latest" },
      ],
    });
  });

  it("works out network rates on the second call", async () => {
    state.containers = [{ Id: "c1", Names: ["/plex"], State: "running", Image: "plex" }];
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    state.statsById.c1 = rawStats;
    await getDockerApps("apps-host-2");

    now.mockReturnValue(102_000);
    state.statsById.c1 = { ...rawStats, networks: { eth0: { rx_bytes: 2010, tx_bytes: 4020 } } };
    const result = await getDockerApps("apps-host-2");
    now.mockRestore();

    expect(result.apps[0]).toMatchObject({ rxRate: 1000, txRate: 2000 });
  });

  it("omits memory and network fields the stats don't have", async () => {
    state.containers = [{ Id: "abc123", State: "running", Image: "sha256:feed" }];
    state.statsById.abc123 = { cpu_stats: {}, precpu_stats: {}, memory_stats: {} };

    const result = await getDockerApps("apps-host-3");

    expect(result.apps[0]).toEqual({
      name: "abc123",
      state: "running",
      status: undefined,
      image: "sha256:feed",
      version: null,
      cpu: 0,
      mem: null,
    });
  });

  it("reports a stats error on the container instead of failing", async () => {
    state.containers = [{ Id: "c1", Names: ["/plex"], State: "running", Image: "plex" }];
    state.statsById.c1 = new Error("container is restarting");
    state.info = new Error("info failed");

    const result = await getDockerApps("apps-host-4");

    expect(result.host).toEqual({ cpus: null, memory: null });
    expect(result.apps[0]).toMatchObject({ name: "plex", error: "container is restarting" });
  });

  it("uses a generic message for errors without one", async () => {
    state.containers = [{ Id: "c1", Names: ["/plex"], State: "running", Image: "plex" }];
    state.docker.getContainer = vi.fn(() => ({ stats: vi.fn(() => Promise.reject(null)) }));

    const result = await getDockerApps("apps-host-5");

    expect(result.apps[0].error).toBe("stats unavailable");
  });

  it("returns an error for an unknown server", async () => {
    getDockerArguments.mockReturnValue(null);

    expect(await getDockerApps("nope")).toEqual({ error: "Docker server 'nope' is not in docker.yaml" });
  });

  it("returns an error when the container list is not an array", async () => {
    state.docker.listContainers = vi.fn(async () => ({ message: "bad" }));

    expect(await getDockerApps("apps-host-6")).toEqual({ error: "query failed" });
  });
});
