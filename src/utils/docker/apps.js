import Docker from "dockerode";

import getDockerArguments from "utils/config/docker";
import { calculateThroughput, calculateUsedMemory } from "utils/docker/stats-helpers";

// Every container on a docker server with live stats, for the dashboard's
// "Running apps" table. Network counters from docker are cumulative, so rates
// are worked out against the previous sample kept here.
const previousSamples = new Map();

export function hostCpuPercent(raw) {
  const cpuDelta = raw?.cpu_stats?.cpu_usage?.total_usage - raw?.precpu_stats?.cpu_usage?.total_usage;
  const systemDelta = raw?.cpu_stats?.system_cpu_usage - raw?.precpu_stats?.system_cpu_usage;
  if (!(systemDelta > 0) || !(cpuDelta > 0)) return 0;
  // share of the whole host (docker's own figure is per-core, i.e. up to N x 100%)
  return Math.round((cpuDelta / systemDelta) * 1000) / 10;
}

export function imageVersion(container) {
  const label = container?.Labels?.["org.opencontainers.image.version"];
  if (label) return label;
  const image = container?.Image ?? "";
  if (image.startsWith("sha256:")) return null;
  const tag = image.split("/").pop().split("@")[0].split(":")[1];
  return tag ?? "latest";
}

export function rate(key, rx, tx, now = Date.now()) {
  const previous = previousSamples.get(key);
  previousSamples.set(key, { rx, tx, at: now });
  if (!previous || now <= previous.at || rx < previous.rx || tx < previous.tx) return { rxRate: null, txRate: null };
  const seconds = (now - previous.at) / 1000;
  return { rxRate: (rx - previous.rx) / seconds, txRate: (tx - previous.tx) / seconds };
}

async function statsFor(docker, server, container) {
  try {
    const raw = await docker.getContainer(container.Id).stats({ stream: false });
    const result = { cpu: hostCpuPercent(raw), mem: raw.memory_stats?.usage ? calculateUsedMemory(raw) : null };
    if (raw.networks) {
      const { rxBytes, txBytes } = calculateThroughput(raw);
      Object.assign(result, rate(`${server}/${container.Id}`, rxBytes, txBytes));
    }
    return result;
  } catch (e) {
    return { error: e?.message ?? "stats unavailable" };
  }
}

export async function getDockerApps(server) {
  const dockerArgs = getDockerArguments(server);
  if (!dockerArgs) return { error: `Docker server '${server}' is not in docker.yaml` };
  const docker = new Docker(dockerArgs.conn);

  const [containers, info] = await Promise.all([docker.listContainers({ all: true }), docker.info().catch(() => null)]);
  if (!Array.isArray(containers)) return { error: "query failed" };

  const stats = await Promise.all(
    containers.map((container) => (container.State === "running" ? statsFor(docker, server, container) : null)),
  );

  return {
    host: { cpus: info?.NCPU ?? null, memory: info?.MemTotal ?? null },
    apps: containers.map((container, i) => ({
      name: (container.Names?.[0] ?? container.Id).replace(/^\//, ""),
      state: container.State,
      status: container.Status,
      image: container.Image,
      version: imageVersion(container),
      ...(stats[i] ?? {}),
    })),
  };
}
