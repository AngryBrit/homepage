import { useEffect, useRef, useState } from "react";
import useSWR from "swr";

import { STATUS } from "./status-context";

// Liveness from the service-level checks homepage already supports:
// `ping`, `siteMonitor` and `container` (+ `server`). Each is optional.
export default function useServiceHealth(service, groupName) {
  const params = new URLSearchParams({ groupName: groupName ?? "", serviceName: service?.name ?? "" }).toString();

  const { data: ping, error: pingError } = useSWR(service?.ping ? `/api/ping?${params}` : null, {
    refreshInterval: 30000,
  });
  const { data: monitor, error: monitorError } = useSWR(service?.siteMonitor ? `/api/siteMonitor?${params}` : null, {
    refreshInterval: 30000,
  });
  const { data: docker, error: dockerError } = useSWR(
    service?.container ? `/api/docker/statuses?server=${encodeURIComponent(service.server || "")}` : null,
  );

  // uptime % of site monitor checks seen since the page loaded
  const checks = useRef({ ok: 0, total: 0 });
  const [uptime, setUptime] = useState(null);
  useEffect(() => {
    if (!service?.siteMonitor || (!monitor && !monitorError)) return;
    const ok = !monitorError && !monitor?.error && monitor?.status < 400;
    checks.current.total += 1;
    if (ok) checks.current.ok += 1;
    setUptime((checks.current.ok / checks.current.total) * 100);
  }, [monitor, monitorError, service?.siteMonitor]);

  const result = {
    configured: Boolean(service?.ping || service?.siteMonitor || service?.container),
    status: STATUS.UNKNOWN,
    message: "",
    latency: undefined,
    httpStatus: undefined,
    uptime,
    containerState: undefined,
  };

  const problems = [];
  let anyData = false;

  if (service?.ping) {
    if (pingError || ping?.error) problems.push({ level: STATUS.OFFLINE, message: "Ping failed" });
    else if (ping) {
      anyData = true;
      if (!ping.alive) problems.push({ level: STATUS.OFFLINE, message: "Host not responding to ping" });
      else if (result.latency === undefined && ping.time !== undefined) result.latency = Number(ping.time);
    }
  }

  if (service?.siteMonitor) {
    if (monitorError || monitor?.error) problems.push({ level: STATUS.OFFLINE, message: "HTTP check failed" });
    else if (monitor) {
      anyData = true;
      result.httpStatus = monitor.status;
      result.latency = monitor.latency;
      if (monitor.status > 403) problems.push({ level: STATUS.OFFLINE, message: `HTTP ${monitor.status}` });
    }
  }

  if (service?.container) {
    const entry = docker?.statuses?.[service.container];
    if (dockerError || docker?.error) problems.push({ level: STATUS.ATTENTION, message: "Docker status unavailable" });
    else if (docker) {
      anyData = true;
      result.containerState = entry?.status ?? "not found";
      if (!entry) problems.push({ level: STATUS.OFFLINE, message: "Container not found" });
      else if (!entry.status?.includes("running")) {
        problems.push({ level: STATUS.OFFLINE, message: `Container ${entry.status}` });
      } else if (entry.health === "unhealthy") {
        problems.push({ level: STATUS.ATTENTION, message: "Container unhealthy" });
      }
    }
  }

  if (problems.some((p) => p.level === STATUS.OFFLINE)) {
    result.status = STATUS.OFFLINE;
  } else if (problems.length) {
    result.status = STATUS.ATTENTION;
  } else if (anyData) {
    result.status = STATUS.ONLINE;
  }
  result.message = problems.map((p) => p.message).join(" · ");

  return result;
}
