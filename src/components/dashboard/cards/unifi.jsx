import classNames from "classnames";
import { useTranslation } from "next-i18next/pages";
import { useContext, useMemo, useState } from "react";
import { MdBarChart, MdShowChart } from "react-icons/md";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ThemeContext } from "utils/contexts/theme";

import { useCardStatus } from "../status-context";
import { Dot, ErrorNote, ServiceCard, Skeleton, StatusBadge } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const PALETTE = {
  dark: { down: "#4cc3e6", up: "#b48cf6", grid: "#1a2440", axis: "#637089" },
  light: { down: "#2bb3d9", up: "#9b7ff0", grid: "#e7ebf2", axis: "#8a94a6" },
};

function Segmented({ options, value, onChange, label }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-lg border border-(--dash-card-border) bg-(--dash-tile) p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          title={option.title}
          className={classNames(
            "flex items-center rounded-md px-2.5 py-1 text-xs font-medium",
            value === option.value
              ? "bg-(--dash-card) text-(--dash-text) shadow-sm"
              : "text-(--dash-muted) hover:text-(--dash-text)",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Tile({ label, children }) {
  return (
    <div className="min-w-0 rounded-xl bg-(--dash-tile) px-3 py-2.5">
      <div className="truncate text-xs text-(--dash-muted)">{label}</div>
      <div className="mt-0.5 truncate text-lg font-semibold text-(--dash-text)">{children}</div>
    </div>
  );
}

function Unit({ children }) {
  return <span className="ml-1 text-xs font-normal text-(--dash-muted)">{children}</span>;
}

function formatMbps(t, value) {
  if (value === null || value === undefined) return "-";
  return t("common.number", { value, maximumFractionDigits: value < 10 ? 1 : 0 });
}

function TrafficTooltip({ active, payload, label, t, formatTime }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="dash rounded-lg border border-(--dash-card-border) bg-(--dash-card) px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 text-(--dash-muted)">{formatTime(label)}</div>
      <div className="text-(--dash-text)">
        ↓ {formatMbps(t, row.down)} · ↑ {formatMbps(t, row.up)} Mbps
      </div>
    </div>
  );
}

function TopClients({ data, error, t }) {
  const clients = data?.clients ?? [];
  const max = clients[0]?.bytes || 1;
  return (
    <div className="dash-top-clients flex flex-col rounded-2xl bg-(--dash-accent) p-4 text-(--dash-accent-text) lg:w-64 xl:w-72 shrink-0">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <span className="text-base font-semibold">{t("dashboard.cards.unifi.topClients")}</span>
        {data && (
          <span className="text-xs font-semibold opacity-90">
            {data.window === "24h" ? t("dashboard.cards.unifi.last24h") : t("dashboard.cards.unifi.thisSession")}
          </span>
        )}
      </div>
      {error && <div className="text-xs opacity-80">{t("dashboard.cards.unifi.clientsUnavailable")}</div>}
      {!data && !error && <div className="h-40 animate-pulse rounded-lg bg-white/10" />}
      {data && clients.length === 0 && <div className="text-xs opacity-80">{t("dashboard.cards.unifi.noClients")}</div>}
      <ul className="space-y-3">
        {clients.map((client) => (
          <li key={client.name}>
            <div className="flex items-baseline justify-between gap-2 text-sm font-semibold">
              <span className="truncate">{client.name}</span>
              <span className="shrink-0 font-medium">{t("common.bytes", { value: client.bytes })}</span>
            </div>
            <div className="mt-1 h-1 w-full rounded-full bg-white/25">
              <div className="h-full rounded-full bg-white" style={{ width: `${(client.bytes / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function UnifiCard({ service, widget, id, health }) {
  const { t, i18n } = useTranslation();
  const { theme } = useContext(ThemeContext);
  const colours = PALETTE[theme === "light" ? "light" : "dark"];
  const [range, setRange] = useState("24h");
  const [chartType, setChartType] = useState("bar");

  const { data: sites, error: sitesError } = useWidgetAPI(widget, "stat/sites", { refreshInterval: 30000 });
  const { data: traffic, error: trafficError } = useWidgetAPI(widget, "dashboard/traffic", {
    range,
    refreshInterval: 5 * 60 * 1000,
  });
  const { data: clients, error: clientsError } = useWidgetAPI(widget, "dashboard/clients", {
    refreshInterval: 5 * 60 * 1000,
  });

  const site = widget.site
    ? sites?.data?.find((s) => s.desc === widget.site)
    : sites?.data?.find((s) => s.name === "default");
  const siteError = sites && !site ? { message: `Site '${widget.site ?? "default"}' not found` } : null;
  const healthBy = (name) => site?.health?.find((h) => h.subsystem === name);
  const wan = healthBy("wan");
  const www = healthBy("www");
  const lan = healthBy("lan");
  const wlan = healthBy("wlan");

  const warnings = site
    ? [
        wan && wan.status !== "ok" && wan.status !== "unknown" && t("dashboard.cards.unifi.wanDown"),
        lan?.status === "error" && t("dashboard.cards.unifi.subsystemProblem", { name: "LAN" }),
        wlan?.status === "error" && t("dashboard.cards.unifi.subsystemProblem", { name: "Wi-Fi" }),
      ]
    : [];
  const { status } = useCardStatus(id, service.name, {
    error: sitesError ?? siteError,
    data: site,
    warnings,
    health,
  });

  const rateDown = (wan?.["rx_bytes-r"] ?? www?.["rx_bytes-r"]) * 8e-6;
  const rateUp = (wan?.["tx_bytes-r"] ?? www?.["tx_bytes-r"]) * 8e-6;
  const uptimeDays = wan?.["gw_system-stats"]?.uptime ? wan["gw_system-stats"].uptime / 86400 : null;
  const wired = lan?.num_user ?? clients?.wired;
  const wireless = wlan?.num_user ?? clients?.wireless;

  const locale = i18n?.language;
  const formatTick = useMemo(() => {
    const opts = range === "7d" ? { weekday: "short" } : { hour: "numeric" };
    const fmt = new Intl.DateTimeFormat(locale, opts);
    return (value) => fmt.format(new Date(value));
  }, [range, locale]);
  const formatTooltipTime = useMemo(() => {
    const opts =
      range === "7d" ? { weekday: "long", day: "numeric", month: "short" } : { hour: "numeric", minute: "2-digit" };
    const fmt = new Intl.DateTimeFormat(locale, opts);
    return (value) => fmt.format(new Date(value));
  }, [range, locale]);

  const points = traffic?.points ?? [];
  const peakLabel = {
    "5min": t("dashboard.cards.unifi.peak5min"),
    hourly: t("dashboard.cards.unifi.peakHourly"),
    daily: t("dashboard.cards.unifi.peakDaily"),
  }[traffic?.peakWindow ?? (range === "7d" ? "hourly" : "5min")];

  const aside = (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <Segmented
        label={t("dashboard.cards.unifi.chartType")}
        value={chartType}
        onChange={setChartType}
        options={[
          { value: "line", label: <MdShowChart className="h-4 w-4" />, title: t("dashboard.cards.unifi.line") },
          { value: "bar", label: <MdBarChart className="h-4 w-4" />, title: t("dashboard.cards.unifi.bars") },
        ]}
      />
      <span className="hidden items-center gap-1.5 text-xs text-(--dash-muted) sm:flex">
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: colours.down }} />
        {t("dashboard.cards.unifi.download")}
      </span>
      <span className="hidden items-center gap-1.5 text-xs text-(--dash-muted) sm:flex">
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: colours.up }} />
        {t("dashboard.cards.unifi.upload")}
      </span>
      <Segmented
        label={t("dashboard.cards.unifi.range")}
        value={range}
        onChange={setRange}
        options={[
          { value: "24h", label: t("dashboard.cards.unifi.hours24") },
          { value: "7d", label: t("dashboard.cards.unifi.days7") },
        ]}
      />
      {status !== "online" && <StatusBadge status={status} />}
    </div>
  );

  if (sitesError || siteError) {
    return (
      <ServiceCard service={service} status={status}>
        <ErrorNote error={sitesError ?? siteError} />
      </ServiceCard>
    );
  }

  const ChartComponent = chartType === "bar" ? BarChart : AreaChart;

  return (
    <ServiceCard service={service} status={status} aside={aside} wrapAside>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile label={t("dashboard.cards.unifi.now")}>
          {site ? (
            <>
              <span style={{ color: colours.down }}>
                ↓ {formatMbps(t, Number.isFinite(rateDown) ? rateDown : null)}
              </span>{" "}
              <span style={{ color: colours.up }}>↑ {formatMbps(t, Number.isFinite(rateUp) ? rateUp : null)}</span>
              <Unit>Mbps</Unit>
            </>
          ) : (
            <Skeleton className="h-5 w-24" />
          )}
        </Tile>
        <Tile label={peakLabel}>
          {traffic ? (
            <>
              {formatMbps(t, traffic.peak?.down)}
              <Unit>Mbps</Unit>
            </>
          ) : trafficError ? (
            "-"
          ) : (
            <Skeleton className="h-5 w-16" />
          )}
        </Tile>
        <Tile label={t("dashboard.cards.unifi.wan")}>
          {site ? (
            <span className="flex items-center gap-2">
              <Dot tone={wan?.status === "ok" ? "ok" : "bad"} />
              {wan?.status === "ok" ? t("dashboard.cards.unifi.up") : t("dashboard.cards.unifi.down")}
              {uptimeDays !== null && (
                <span className="font-semibold">
                  {" · "}
                  {t("dashboard.cards.unifi.days", {
                    value: t("common.number", { value: uptimeDays, maximumFractionDigits: 1 }),
                  })}
                </span>
              )}
            </span>
          ) : (
            <Skeleton className="h-5 w-24" />
          )}
        </Tile>
        <Tile label={t("dashboard.cards.unifi.clients")}>
          {site ? (
            <>
              {t("common.number", { value: (wired ?? 0) + (wireless ?? 0) })}
              <Unit>
                {t("dashboard.cards.unifi.clientSplit", {
                  wired: t("common.number", { value: wired ?? 0 }),
                  wireless: t("common.number", { value: wireless ?? 0 }),
                })}
              </Unit>
            </>
          ) : (
            <Skeleton className="h-5 w-24" />
          )}
        </Tile>
      </div>

      <div className="flex min-h-[22rem] flex-1 flex-col gap-4 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="mb-2 text-xs text-(--dash-muted)">
            {range === "7d" ? t("dashboard.cards.unifi.dailyAverages") : t("dashboard.cards.unifi.hourlyAverages")}
          </div>
          <div className="relative min-h-64 flex-1">
            {trafficError && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-(--dash-muted)">
                {t("dashboard.cards.unifi.trafficUnavailable")}
              </div>
            )}
            {!traffic && !trafficError && <Skeleton className="absolute inset-0" />}
            {traffic && (
              <ResponsiveContainer width="100%" height="100%">
                <ChartComponent data={points} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke={colours.grid} />
                  <XAxis
                    dataKey="time"
                    tickFormatter={formatTick}
                    stroke={colours.axis}
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    minTickGap={24}
                  />
                  <YAxis stroke={colours.axis} tickLine={false} axisLine={false} fontSize={11} width={44} />
                  <Tooltip
                    cursor={{ fill: colours.grid, opacity: 0.5 }}
                    content={<TrafficTooltip t={t} formatTime={formatTooltipTime} />}
                  />
                  {chartType === "bar" ? (
                    <>
                      <Bar dataKey="down" fill={colours.down} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                      <Bar dataKey="up" fill={colours.up} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    </>
                  ) : (
                    <>
                      <Area
                        type="monotone"
                        dataKey="down"
                        stroke={colours.down}
                        fill={colours.down}
                        fillOpacity={0.15}
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="up"
                        stroke={colours.up}
                        fill={colours.up}
                        fillOpacity={0.15}
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                    </>
                  )}
                </ChartComponent>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <TopClients data={clients} error={clientsError} t={t} />
      </div>
    </ServiceCard>
  );
}
