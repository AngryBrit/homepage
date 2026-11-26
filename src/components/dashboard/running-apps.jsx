import classNames from "classnames";
import { useTranslation } from "next-i18next/pages";
import { useMemo } from "react";
import { MdApps } from "react-icons/md";
import useSWR from "swr";

import { STATUS, useReportStatus } from "./status-context";
import { Dot, ErrorNote, Panel } from "./ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const REFRESH = 30000;

function findUnraidWidget(services, name) {
  const all = [];
  const walk = (group) => {
    (group.services ?? []).forEach((s) => all.push(s));
    (group.groups ?? []).forEach(walk);
  };
  (services ?? []).forEach(walk);
  const candidates = name ? all.filter((s) => s.name === name) : all;
  for (const service of candidates) {
    const widget = service.widgets?.find((w) => w.type === "unraid");
    if (widget) return { service, widget };
  }
  return { service: null, widget: null };
}

// rows from docker stats and/or the Unraid API, merged by container name
export function mergeApps(dockerApps, unraidContainers) {
  const rows = new Map();
  (dockerApps ?? []).forEach((app) => rows.set(app.name, { ...app }));
  (unraidContainers ?? []).forEach((c) => {
    const row = rows.get(c.name) ?? { name: c.name, state: c.state, status: c.status, image: c.image };
    rows.set(c.name, { ...row, updateAvailable: c.updateAvailable, autoStart: c.autoStart });
  });
  return [...rows.values()];
}

function MeterCell({ value, max, label, tone = "bg-(--dash-accent)" }) {
  const pct = max > 0 && value > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-4">
      <div className="h-1.5 min-w-20 flex-1 overflow-hidden rounded-full bg-(--dash-track)">
        <div className={classNames("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-20 shrink-0 text-right text-(--dash-text)">{label}</span>
    </div>
  );
}

function VersionCell({ app, t }) {
  if (app.updateAvailable) {
    return (
      <span className="inline-flex rounded-full border border-(--dash-warn)/40 bg-(--dash-warn)/15 px-2.5 py-0.5 text-xs font-medium text-(--dash-warn) whitespace-nowrap">
        {t("dashboard.apps.updateAvailable")}
      </span>
    );
  }
  if (app.updateAvailable === false) {
    return <span className="text-(--dash-muted) whitespace-nowrap">{t("dashboard.apps.upToDate")}</span>;
  }
  return (
    <span className="text-(--dash-muted) whitespace-nowrap" title={app.image}>
      {app.version ?? "-"}
    </span>
  );
}

export default function RunningApps({ options, services }) {
  const { t } = useTranslation();
  const server = options.server;
  const showStopped = options.showStopped === true;
  const hidden = useMemo(() => new Set(options.hide ?? []), [options.hide]);

  const { data: docker, error: dockerError } = useSWR(
    options.docker === false ? null : `/api/dashboard/apps${server ? `?server=${encodeURIComponent(server)}` : ""}`,
    { refreshInterval: REFRESH },
  );
  const { service: unraidService, widget: unraidWidget } = findUnraidWidget(services, options.unraid);
  const { data: unraid } = useWidgetAPI(unraidWidget ?? {}, unraidWidget ? "docker" : "", { refreshInterval: REFRESH });

  const apps = useMemo(() => {
    const merged = mergeApps(docker?.error ? null : docker?.apps, unraid?.containers).filter(
      (app) => !hidden.has(app.name) && (showStopped || app.state === "running"),
    );
    return merged.sort((a, b) => {
      if ((a.state === "running") !== (b.state === "running")) return a.state === "running" ? -1 : 1;
      return (b.mem ?? 0) - (a.mem ?? 0) || a.name.localeCompare(b.name);
    });
  }, [docker, unraid, hidden, showStopped]);

  const running = apps.filter((a) => a.state === "running");
  const updates = apps.filter((a) => a.updateAvailable).length;
  const cpuTotal = running.reduce((sum, a) => sum + (a.cpu ?? 0), 0);
  const memTotal = running.reduce((sum, a) => sum + (a.mem ?? 0), 0);
  const maxCpu = Math.max(0, ...apps.map((a) => a.cpu ?? 0));
  const maxMem = Math.max(0, ...apps.map((a) => a.mem ?? 0));
  const hasStats = apps.some((a) => a.cpu !== undefined);

  // only surface problems in the header; a healthy table isn't a "service"
  const stoppedAutostart = (unraid?.containers ?? []).filter(
    (c) => c.autoStart && c.state !== "running" && !hidden.has(c.name),
  );
  useReportStatus(
    "dash-running-apps",
    options.title ?? t("dashboard.apps.title"),
    stoppedAutostart.length ? STATUS.ATTENTION : STATUS.UNKNOWN,
    stoppedAutostart.length
      ? t("dashboard.apps.stopped", { names: stoppedAutostart.map((c) => c.name).join(", ") })
      : "",
  );

  const source = unraidService?.name ?? server ?? "Docker";
  const loading = !docker && !dockerError && !unraid;
  const error = dockerError ?? docker?.error;

  return (
    <Panel id="dash-running-apps" className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white">
          <MdApps className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold text-(--dash-text)">{options.title ?? t("dashboard.apps.title")}</div>
          <div className="text-xs text-(--dash-muted)">
            {t("dashboard.apps.subtitle", { source, seconds: REFRESH / 1000 })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-(--dash-text)">
          <span className="flex items-center gap-1.5">
            <Dot tone="ok" />
            {t("dashboard.apps.running", { count: running.length })}
          </span>
          {updates > 0 && (
            <span className="flex items-center gap-1.5">
              <Dot tone="warn" />
              {t("dashboard.apps.updates", { count: updates })}
            </span>
          )}
          {hasStats && (
            <span className="text-(--dash-muted)">
              {t("dashboard.apps.totals", {
                cpu: t("common.number", { value: cpuTotal, maximumFractionDigits: 1 }),
                mem: t("common.bbytes", { value: memTotal, maximumFractionDigits: 1 }),
              })}
            </span>
          )}
        </div>
      </div>

      {error && !unraid && <ErrorNote error={error} />}
      {loading && <div className="h-48 animate-pulse rounded-xl bg-(--dash-tile)" />}

      {apps.length > 0 && (
        <div className="-mx-1 overflow-x-auto px-1">
          <table className="w-full min-w-[56rem] border-separate border-spacing-y-1.5 text-sm">
            <thead>
              <tr className="text-left text-xs text-(--dash-muted)">
                <th className="px-3 py-1 font-normal">{t("dashboard.apps.app")}</th>
                <th className="px-3 py-1 font-normal">{t("dashboard.apps.status")}</th>
                {hasStats && <th className="px-3 py-1 font-normal">{t("dashboard.apps.cpu")}</th>}
                {hasStats && <th className="px-3 py-1 font-normal">{t("dashboard.apps.memory")}</th>}
                {hasStats && <th className="px-3 py-1 font-normal">{t("dashboard.apps.network")}</th>}
                <th className="px-3 py-1 font-normal">{t("dashboard.apps.version")}</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((app) => {
                const isRunning = app.state === "running";
                return (
                  <tr key={app.name} className="bg-(--dash-tile)">
                    <td className="rounded-l-lg px-3 py-2.5 font-semibold text-(--dash-text)">{app.name}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap" title={app.status}>
                      <span className="flex items-center gap-1.5 text-(--dash-text)">
                        <Dot tone={isRunning ? "ok" : app.autoStart ? "bad" : "muted"} />
                        {isRunning ? t("dashboard.apps.stateRunning") : t(`docker.${app.state}`, app.state)}
                      </span>
                    </td>
                    {hasStats && (
                      <td className="px-3 py-2.5">
                        {isRunning && app.cpu !== undefined ? (
                          <MeterCell
                            value={app.cpu}
                            max={maxCpu}
                            label={`${t("common.number", { value: app.cpu, maximumFractionDigits: 1 })}%`}
                          />
                        ) : (
                          <span className="text-(--dash-muted)">-</span>
                        )}
                      </td>
                    )}
                    {hasStats && (
                      <td className="px-3 py-2.5">
                        {isRunning && app.mem ? (
                          <MeterCell
                            value={app.mem}
                            max={maxMem}
                            tone="bg-(--dash-ok)"
                            label={t("common.bbytes", { value: app.mem, maximumFractionDigits: 1 })}
                          />
                        ) : (
                          <span className="text-(--dash-muted)">-</span>
                        )}
                      </td>
                    )}
                    {hasStats && (
                      <td className="px-3 py-2.5 whitespace-nowrap text-(--dash-text)">
                        {isRunning && app.rxRate !== undefined ? (
                          <>
                            ↓{" "}
                            {app.rxRate === null
                              ? "…"
                              : t("common.number", { value: (app.rxRate * 8) / 1e6, maximumFractionDigits: 1 })}{" "}
                            ↑{" "}
                            {app.txRate === null
                              ? "…"
                              : t("common.number", { value: (app.txRate * 8) / 1e6, maximumFractionDigits: 1 })}{" "}
                            <span className="text-(--dash-muted)">Mbps</span>
                          </>
                        ) : (
                          <span className="text-(--dash-muted)">-</span>
                        )}
                      </td>
                    )}
                    <td className="rounded-r-lg px-3 py-2.5">
                      <VersionCell app={app} t={t} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
