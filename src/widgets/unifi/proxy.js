import getServiceWidget from "utils/config/service-helpers";
import { getPrivateWidgetOptions } from "utils/config/widget-helpers";
import createLogger from "utils/logger";
import createUnifiProxyHandler from "utils/proxy/handlers/unifi";
import { httpProxy } from "utils/proxy/http";

const udmpPrefix = "/proxy/network";

async function getWidget(req, logger) {
  const { group, service, index } = req.query;

  let widget = null;
  if (group === "unifi_console" && service === "unifi_console") {
    // info widget
    const infowidgetIndex = req.query?.query ? JSON.parse(req.query.query).index : undefined;
    widget = await getPrivateWidgetOptions("unifi_console", infowidgetIndex);
    if (!widget) {
      logger.debug("Error retrieving settings for this Unifi widget");
      return null;
    }
    widget.type = "unifi";
  } else {
    if (!group || !service) {
      logger.debug("Invalid or missing service '%s' or group '%s'", service, group);
      return null;
    }

    widget = await getServiceWidget(group, service, index);

    if (!widget) {
      logger.debug("Invalid or missing widget for service '%s' in group '%s'", service, group);
      return null;
    }
  }

  return widget;
}

async function resolveRequestContext({ cachedPrefix, widget }) {
  const headers = {};

  if (widget.key) {
    headers["X-API-KEY"] = widget.key;
    headers.Accept = "application/json";
    return { headers, prefix: udmpPrefix };
  }

  if (cachedPrefix !== null) {
    return { headers, prefix: cachedPrefix };
  }

  const [, , , responseHeaders] = await httpProxy(widget.url);
  let prefix = "";
  let csrfToken;

  if (responseHeaders?.["x-csrf-token"]) {
    prefix = udmpPrefix;
    csrfToken = responseHeaders["x-csrf-token"];
  } else if (responseHeaders?.["access-control-expose-headers"] || responseHeaders?.["Access-Control-Expose-Headers"]) {
    prefix = udmpPrefix;
  }

  return { csrfToken, headers, prefix };
}

const baseHandler = createUnifiProxyHandler({
  proxyName: "unifiProxyHandler",
  resolveWidget: getWidget,
  resolveRequestContext,
  getLoginEndpoint: ({ prefix }) => (prefix === udmpPrefix ? "auth/login" : "login"),
});

// --- dashboard layout (fork) -------------------------------------------------
// "dashboard/traffic?range=24h|7d" -> WAN throughput history
// "dashboard/clients"              -> top clients by data used
// Both are assembled from several controller calls made through baseHandler so
// login / prefix detection behave exactly like the classic widget.

const logger = createLogger("unifiDashboard");
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const TOP_CLIENTS = 10;

function captureResponse() {
  const out = { statusCode: 200, body: null };
  out.status = (code) => {
    out.statusCode = code;
    return out;
  };
  out.send = (body) => {
    out.body = body;
    return out;
  };
  out.json = out.send;
  out.end = out.send;
  out.setHeader = () => out;
  return out;
}

async function callController(req, endpoint, body) {
  const inner = { ...req, query: { ...req.query, endpoint }, unifiRequest: body ? { body } : undefined };
  const out = captureResponse();
  await baseHandler(inner, out);
  let json = out.body;
  if (json && (Buffer.isBuffer(json) || typeof json === "string")) {
    try {
      json = JSON.parse(json.toString());
    } catch {
      json = null;
    }
  }
  return { status: out.statusCode, json };
}

async function resolveSite(req, widget) {
  const { status, json } = await callController(req, "stat/sites");
  if (status !== 200) return { status, error: json?.error ?? { message: `HTTP Error ${status}` } };
  const sites = json?.data ?? [];
  const site = widget.site ? sites.find((s) => s.desc === widget.site) : sites.find((s) => s.name === "default");
  if (!site) return { status: 404, error: { message: `Site '${widget.site ?? "default"}' not found` } };
  return { site };
}

function toMbps(bytes, seconds) {
  const n = Number(bytes);
  return Number.isFinite(n) ? (n * 8) / seconds / 1e6 : 0;
}

export function buildTraffic(rows, intervalSeconds) {
  return (rows ?? [])
    .filter((row) => row?.time)
    .sort((a, b) => a.time - b.time)
    .map((row) => ({
      time: row.time,
      down: toMbps(row["wan-rx_bytes"], intervalSeconds),
      up: toMbps(row["wan-tx_bytes"], intervalSeconds),
    }));
}

function peakOf(points) {
  return points.reduce((peak, p) => ({ down: Math.max(peak.down, p.down), up: Math.max(peak.up, p.up) }), {
    down: 0,
    up: 0,
  });
}

async function trafficHandler(req, res, site, range) {
  const end = Date.now();
  const attrs = ["time", "wan-rx_bytes", "wan-tx_bytes"];
  const is7d = range === "7d";
  const report = is7d ? "daily.site" : "hourly.site";
  const interval = is7d ? 86400 : 3600;
  const start = end - (is7d ? 7 * DAY : DAY);

  const main = await callController(req, `s/${site.name}/stat/report/${report}`, { attrs, start, end });
  if (main.status !== 200) {
    return res.status(main.status).json({ error: main.json?.error ?? { message: `HTTP Error ${main.status}` } });
  }
  const points = buildTraffic(main.json?.data, interval);

  // finer-grained peak: 5-minute samples over 24h, or hourly over 7 days
  const fine = await callController(req, `s/${site.name}/stat/report/${is7d ? "hourly.site" : "5minutes.site"}`, {
    attrs,
    start,
    end,
  });
  const finePoints = fine.status === 200 ? buildTraffic(fine.json?.data, is7d ? 3600 : 300) : [];

  return res.status(200).json({
    range: is7d ? "7d" : "24h",
    interval,
    points,
    peak: finePoints.length ? peakOf(finePoints) : peakOf(points),
    peakWindow: finePoints.length ? (is7d ? "hourly" : "5min") : is7d ? "daily" : "hourly",
  });
}

export function rankClients(stations, usage) {
  const named = new Map(
    (stations ?? []).map((sta) => [
      sta.mac,
      {
        name: sta.name || sta.hostname || sta.oui || sta.mac,
        wired: Boolean(sta.is_wired),
        session:
          Math.max(Number(sta.rx_bytes) || 0, Number(sta["wired-rx_bytes"]) || 0) +
          Math.max(Number(sta.tx_bytes) || 0, Number(sta["wired-tx_bytes"]) || 0),
      },
    ]),
  );

  const totals = new Map();
  (usage ?? []).forEach((row) => {
    const mac = row.user ?? row.mac;
    if (!mac) return;
    totals.set(mac, (totals.get(mac) ?? 0) + (Number(row.rx_bytes) || 0) + (Number(row.tx_bytes) || 0));
  });

  const useReport = totals.size > 0;
  const entries = useReport
    ? [...totals.entries()].map(([mac, bytes]) => ({ name: named.get(mac)?.name ?? mac, bytes }))
    : [...named.values()].map(({ name, session }) => ({ name, bytes: session }));

  return {
    window: useReport ? "24h" : "session",
    wired: [...named.values()].filter((c) => c.wired).length,
    wireless: [...named.values()].filter((c) => !c.wired).length,
    clients: entries
      .filter((c) => c.bytes > 0)
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, TOP_CLIENTS),
  };
}

async function clientsHandler(req, res, site) {
  const sta = await callController(req, `s/${site.name}/stat/sta`);
  if (sta.status !== 200) {
    return res.status(sta.status).json({ error: sta.json?.error ?? { message: `HTTP Error ${sta.status}` } });
  }
  const stations = sta.json?.data ?? [];

  // per-client usage over 24h; controllers that don't support it fall back to session totals
  const end = Date.now();
  const macs = stations.map((s) => s.mac).filter(Boolean);
  let usage = [];
  if (macs.length) {
    const report = await callController(req, `s/${site.name}/stat/report/hourly.user`, {
      attrs: ["time", "rx_bytes", "tx_bytes"],
      start: end - DAY,
      end,
      macs,
    });
    if (report.status === 200) usage = report.json?.data ?? [];
    else logger.debug("hourly.user report unavailable (%d); using session totals", report.status);
  }

  return res.status(200).json(rankClients(stations, usage));
}

export default async function unifiProxyHandler(req, res) {
  const endpoint = req.query?.endpoint ?? "";
  if (!endpoint.startsWith("dashboard/")) return baseHandler(req, res);

  const widget = await getWidget(req, logger);
  if (!widget) return res.status(400).json({ error: "Invalid proxy service type" });

  const { site, status, error } = await resolveSite(req, widget);
  if (!site) return res.status(status).json({ error });

  const [path, search = ""] = endpoint.split("?");
  if (path === "dashboard/traffic") {
    const range = new URLSearchParams(search).get("range") === "7d" ? "7d" : "24h";
    return trafficHandler(req, res, site, range);
  }
  if (path === "dashboard/clients") return clientsHandler(req, res, site);

  return res.status(403).json({ error: "Unsupported service endpoint" });
}
