import getServiceWidget from "utils/config/service-helpers";
import createLogger from "utils/logger";
import { asJson } from "utils/proxy/api-helpers";
import { httpProxy } from "utils/proxy/http";

const logger = createLogger("unraidProxyHandler");

const graphqlQuery = `
{
  array {
    state
    capacity {
      kilobytes {
        free
        total
        used
      }
    }
    caches {
      name
      fsType
      fsSize
      fsFree
      fsUsed
    }
  }
  metrics {
    memory {
      active
      available
      percentTotal
    }
    cpu {
      percentTotal
    }
  }
  notifications {
    overview {
      unread {
        total
      }
    }
  }
}
`;

function processUnraidResponse(data) {
  const response = {};

  try {
    data = asJson(data)?.data;

    response["memoryUsedPercent"] = data?.metrics?.memory?.percentTotal ?? null;
    response["memoryUsed"] = data?.metrics?.memory?.active ?? null;
    response["memoryAvailable"] = data?.metrics?.memory?.available ?? null;
    response["cpuPercent"] = data?.metrics?.cpu?.percentTotal ?? null;
    response["unreadNotifications"] = data?.notifications?.overview?.unread?.total ?? null;
    response["arrayState"] = data?.array?.state ?? null;
    response["arrayFree"] = data?.array?.capacity?.kilobytes?.free * 1000 ?? null;
    response["arrayUsed"] = data?.array?.capacity?.kilobytes?.used * 1000 ?? null;
    response["arrayUsedPercent"] =
      (data?.array?.capacity?.kilobytes?.used / data?.array?.capacity?.kilobytes?.total) * 100 ?? null;

    response["caches"] = {};
    if (data?.array?.caches) {
      data.array.caches.forEach((cache) => {
        if (cache.fsType) {
          response.caches[cache.name] = {
            fsFree: cache.fsFree * 1000,
            fsUsed: cache.fsUsed * 1000,
            fsUsedPercent: (cache.fsUsed / cache.fsSize) * 100 ?? null,
          };
        }
      });
    }
  } catch (error) {
    return { error: error.message };
  }

  return response;
}

// --- dashboard layout (fork) -------------------------------------------------

const KIB = 1024;
const HEALTHY_DISK = ["DISK_OK", "DISK_NP", "DISK_NEW"];

const dashboardQuery = `
{
  array {
    state
    capacity { kilobytes { free total used } }
    caches { name fsType fsSize fsFree fsUsed status }
    disks { status numErrors }
  }
  info {
    cpu { brand manufacturer cores threads }
    os { uptime hostname }
  }
  metrics {
    cpu { percentTotal }
    memory { total active available percentTotal }
  }
  notifications {
    overview { unread { info warning alert total } }
    list(filter: { type: UNREAD, offset: 0, limit: 10 }) { id title subject description importance timestamp }
  }
}
`;

const dockerQueryWithUpdates = `{ docker { containers { names image state status autoStart isUpdateAvailable } } }`;
const dockerQueryBasic = `{ docker { containers { names image state status autoStart } } }`;

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function usage(usedKiB, totalKiB, freeKiB) {
  const used = toNumber(usedKiB);
  const total = toNumber(totalKiB);
  const free = toNumber(freeKiB);
  return {
    used: used === null ? null : used * KIB,
    total: total === null ? null : total * KIB,
    free: free === null ? null : free * KIB,
    percent: used !== null && total ? (used / total) * 100 : null,
  };
}

function containerName(container) {
  return (container?.names?.[0] ?? "").replace(/^\//, "");
}

export function processDashboardResponse(data) {
  const array = data?.array;
  const memory = data?.metrics?.memory;
  const memTotal = toNumber(memory?.total);
  const memUsed = toNumber(memory?.active);
  const items = data?.notifications?.list ?? [];

  return {
    arrayState: array?.state ?? null,
    array: usage(array?.capacity?.kilobytes?.used, array?.capacity?.kilobytes?.total, array?.capacity?.kilobytes?.free),
    pools: (array?.caches ?? [])
      .filter((cache) => cache.fsType)
      .map((cache) => ({
        name: cache.name,
        status: cache.status ?? null,
        ...usage(cache.fsUsed, cache.fsSize, cache.fsFree),
      })),
    diskErrors: (array?.disks ?? []).reduce((sum, disk) => sum + (toNumber(disk.numErrors) ?? 0), 0),
    disksWithProblems: (array?.disks ?? []).filter((disk) => disk.status && !HEALTHY_DISK.includes(disk.status)).length,
    cpu: {
      percent: toNumber(data?.metrics?.cpu?.percentTotal),
      brand: [data?.info?.cpu?.manufacturer, data?.info?.cpu?.brand].filter(Boolean).join(" ") || null,
      cores: toNumber(data?.info?.cpu?.cores),
      threads: toNumber(data?.info?.cpu?.threads),
    },
    memory: {
      total: memTotal,
      used: memUsed,
      percent: memUsed !== null && memTotal ? (memUsed / memTotal) * 100 : toNumber(memory?.percentTotal),
    },
    bootTime: data?.info?.os?.uptime ?? null,
    hostname: data?.info?.os?.hostname ?? null,
    notifications: {
      unread: data?.notifications?.overview?.unread ?? null,
      items: items.map(({ id, title, subject, description, importance, timestamp }) => ({
        id,
        title,
        subject,
        description,
        importance,
        timestamp,
      })),
    },
  };
}

export function processDockerResponse(data, updatesSupported) {
  const containers = (data?.docker?.containers ?? []).map((container) => ({
    name: containerName(container),
    image: container.image ?? null,
    state: container.state?.toLowerCase() ?? null,
    status: container.status ?? null,
    autoStart: container.autoStart ?? null,
    updateAvailable: updatesSupported ? (container.isUpdateAvailable ?? null) : null,
  }));
  return { updatesSupported, containers };
}

async function runQuery(widget, query) {
  const url = new URL(widget.url + "/graphql");
  const [status, , data] = await httpProxy(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "X-API-Key": `${widget.key}` },
    body: JSON.stringify({ query }),
  });
  let json = null;
  try {
    json = asJson(data);
  } catch {
    json = null;
  }
  return { status, raw: data, json };
}

async function dashboardHandler(widget, endpoint, res) {
  if (endpoint === "dashboard") {
    // older Unraid API versions reject unknown fields (HTTP 400), so fall back to
    // the classic widget's query and show what it has
    let result = await runQuery(widget, dashboardQuery);
    if (!result.json?.data?.array && ![401, 403].includes(result.status)) {
      logger.debug("Unraid dashboard query failed (%d), retrying with the basic query", result.status);
      result = await runQuery(widget, graphqlQuery);
    }
    const { status, raw, json } = result;
    if (!json?.data?.array) {
      logger.error("Error getting dashboard data from Unraid: %d. Data: %s", status, raw);
      return res
        .status(status === 200 ? 500 : status)
        .send({ error: { message: "Error calling Unraid API.", data: raw } });
    }
    // partial errors (e.g. a field the API key can't read) still return the rest
    if (json.errors?.length) logger.debug("Unraid dashboard query returned errors: %j", json.errors);
    return res.status(200).json(processDashboardResponse(json.data));
  }

  // docker: isUpdateAvailable only exists on newer Unraid API versions, so retry without it
  let result = await runQuery(widget, dockerQueryWithUpdates);
  let updatesSupported = true;
  if (!result.json?.data?.docker && ![401, 403].includes(result.status)) {
    updatesSupported = false;
    result = await runQuery(widget, dockerQueryBasic);
  }
  if (!result.json?.data?.docker) {
    logger.error("Error getting docker data from Unraid: %d. Data: %s", result.status, result.raw);
    return res
      .status(result.status === 200 ? 500 : result.status)
      .send({ error: { message: "Error calling Unraid API.", data: result.raw } });
  }
  return res.status(200).json(processDockerResponse(result.json.data, updatesSupported));
}

export default async function unraidProxyHandler(req, res) {
  const { group, service, index } = req.query;

  if (!group || !service) {
    logger.debug("Invalid or missing service '%s' or group '%s'", service, group);
    return res.status(400).json({ error: "Invalid proxy service type" });
  }

  const widget = await getServiceWidget(group, service, index);
  if (!widget) {
    logger.debug("Invalid or missing widget for service '%s' in group '%s'", service, group);
    return res.status(400).json({ error: "Invalid proxy service type" });
  }

  if (req.query.endpoint === "dashboard" || req.query.endpoint === "docker") {
    return dashboardHandler(widget, req.query.endpoint, res);
  }

  const url = new URL(widget.url + "/graphql");

  const headers = {
    "Content-Type": "application/json",
    Accept: `application/json`,
    "X-API-Key": `${widget.key}`,
  };

  const params = {
    method: "POST",
    headers,
  };
  params.body = JSON.stringify({
    query: graphqlQuery,
  });

  const [status, , data] = await httpProxy(url, params);

  if (status === 204 || status === 304) {
    return res.status(status).end();
  }

  if (status !== 200) {
    logger.error(
      "Error getting data from Unraid for service '%s' in group '%s': %d.  Data: %s",
      service,
      group,
      status,
      data,
    );
    return res.status(status).send({ error: { message: "Error calling Unraid API.", data } });
  }

  const result = processUnraidResponse(data);
  if (result.error) {
    logger.error("Error processing Unraid data: %s", result.error);
    return res.status(500).json({ error: result.error });
  }

  res.setHeader("Content-Type", "application/json");
  return res.status(status).send(result);
}
