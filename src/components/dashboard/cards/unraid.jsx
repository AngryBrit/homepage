import classNames from "classnames";
import { useTranslation } from "next-i18next/pages";

import { useNow } from "../clock";
import { useCardStatus } from "../status-context";
import { Bar, ErrorNote, ServiceCard, Skeleton } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const ROW_EDGE = {
  ok: "border-l-(--dash-ok)",
  warn: "border-l-(--dash-warn)",
  bad: "border-l-(--dash-bad)",
};

const BADGE = {
  warn: "bg-(--dash-warn) text-black",
  bad: "bg-(--dash-bad) text-white",
};

function SystemRow({ tone = "ok", title, subtitle, value, badge }) {
  return (
    <div
      className={classNames(
        "dash-system-row flex items-center gap-3 rounded-xl border border-l-[3px] border-(--dash-card-border) bg-(--dash-card) px-3 py-2.5",
        ROW_EDGE[tone],
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-(--dash-text)">{title}</div>
        {subtitle && <div className="truncate text-xs text-(--dash-muted)">{subtitle}</div>}
      </div>
      {badge !== undefined && badge !== null && (
        <span
          className={classNames(
            "flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-xs font-semibold",
            BADGE[tone] ?? "bg-(--dash-tile) text-(--dash-text)",
          )}
        >
          {badge}
        </span>
      )}
      {value !== undefined && <div className="shrink-0 text-sm font-semibold text-(--dash-text)">{value}</div>}
    </div>
  );
}

function usageTone(percent) {
  if (percent >= 95) return "bad";
  if (percent >= 85) return "warn";
  return "ok";
}

export default function UnraidCard({ service, widget, id, health }) {
  const { t } = useTranslation();
  const { data, error } = useWidgetAPI(widget, "dashboard", { refreshInterval: 30000 });
  // same key as the Running apps table, so SWR shares one request
  const { data: docker } = useWidgetAPI(widget, "docker", { refreshInterval: 30000 });
  const now = useNow();

  const unread = data?.notifications?.unread;
  const problemNotifications = (data?.notifications?.items ?? []).filter((n) => n.importance !== "INFO");
  const alertCount = unread ? (unread.alert ?? 0) + (unread.warning ?? 0) : problemNotifications.length;
  const updates = (docker?.containers ?? []).filter((c) => c.updateAvailable).map((c) => c.name);
  const pools = data?.pools ?? [];

  const warnings = data
    ? [
        data.arrayState && data.arrayState !== "STARTED" && t(`unraid.${data.arrayState}`),
        data.disksWithProblems > 0 && t("dashboard.cards.unraid.diskProblems", { count: data.disksWithProblems }),
        alertCount > 0 && t("dashboard.cards.unraid.alerts", { count: alertCount }),
        data.array?.percent >= 90 && t("dashboard.cards.unraid.arrayFull", { percent: Math.round(data.array.percent) }),
        ...pools
          .filter((p) => p.percent >= 90)
          .map((p) => t("dashboard.cards.unraid.poolFull", { pool: p.name, percent: Math.round(p.percent) })),
        updates.length > 0 && t("dashboard.cards.unraid.updates", { count: updates.length }),
      ]
    : [];

  const { status } = useCardStatus(id, service.name, { error, data, warnings, health });

  const hostname = data?.hostname;
  const cardService = {
    ...service,
    description: service.description ?? (hostname ? `${t("dashboard.cards.unraid.storage")} · ${hostname}` : undefined),
  };

  if (error) {
    return (
      <ServiceCard service={cardService} status={status}>
        <ErrorNote error={error} />
      </ServiceCard>
    );
  }

  if (!data) {
    return (
      <ServiceCard service={cardService} status={status}>
        <Skeleton className="h-14 w-32" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-48 w-full" />
      </ServiceCard>
    );
  }

  const array = data.array ?? {};
  const uptimeDays = data.bootTime && now ? (now - new Date(data.bootTime).getTime()) / 86400000 : null;
  const latestAlert = problemNotifications[0];

  return (
    <ServiceCard service={cardService} status={status} className="gap-5">
      <div>
        <div className="text-5xl font-semibold leading-none tracking-tight text-(--dash-text)">
          {array.percent === null || array.percent === undefined ? "-" : `${Math.round(array.percent)}%`}
        </div>
        <div className="mt-3 text-sm text-(--dash-text)">
          {t("dashboard.cards.unraid.arrayUsage", {
            used: t("common.bytes", { value: array.used }),
            total: t("common.bytes", { value: array.total }),
          })}
          {data.arrayState && data.arrayState !== "STARTED" && (
            <span className="ml-2 text-(--dash-warn)">({t(`unraid.${data.arrayState}`)})</span>
          )}
        </div>
        <Bar value={array.percent} tone={usageTone(array.percent)} className="mt-3" height="h-2" />
      </div>

      {pools.length > 0 && (
        <div className="space-y-2.5">
          {pools.map((pool) => (
            <div key={pool.name}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate text-(--dash-text)">{pool.name}</span>
                <span className="shrink-0 text-(--dash-muted)">
                  {pool.percent === null ? "-" : `${Math.round(pool.percent)}%`} ·{" "}
                  {t("dashboard.cards.unraid.ofTotal", {
                    used: t("common.bytes", { value: pool.used }),
                    total: t("common.bytes", { value: pool.total }),
                  })}
                </span>
              </div>
              <Bar value={pool.percent} tone={usageTone(pool.percent)} className="mt-1" height="h-1" />
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-(--dash-card-border) pt-4">
        <div className="mb-3 text-sm font-semibold text-(--dash-text)">{t("dashboard.cards.unraid.system")}</div>
        <div className="space-y-2.5">
          <SystemRow
            tone={alertCount > 0 ? (unread?.alert > 0 ? "bad" : "warn") : "ok"}
            title={t("dashboard.cards.unraid.alertsTitle")}
            subtitle={
              latestAlert
                ? [latestAlert.subject, latestAlert.description].filter(Boolean).join(" · ")
                : t("dashboard.cards.unraid.noAlerts")
            }
            badge={alertCount > 0 ? alertCount : undefined}
          />
          {docker && docker.updatesSupported !== false && (
            <SystemRow
              tone={updates.length ? "warn" : "ok"}
              title={t("dashboard.cards.unraid.appUpdates")}
              subtitle={updates.length ? updates.join(", ") : t("dashboard.cards.unraid.allUpToDate")}
              badge={updates.length ? updates.length : undefined}
            />
          )}
          <SystemRow
            tone={data.cpu?.percent >= 90 ? "warn" : "ok"}
            title={t("unraid.cpu")}
            subtitle={data.cpu?.brand}
            value={
              data.cpu?.percent === null
                ? "-"
                : t("common.percent", { value: data.cpu.percent, maximumFractionDigits: 0 })
            }
          />
          <SystemRow
            tone={data.memory?.percent >= 90 ? "warn" : "ok"}
            title={t("dashboard.cards.unraid.memory")}
            subtitle={
              data.memory?.total
                ? t("dashboard.cards.unraid.ofTotalUsed", {
                    used: t("common.bbytes", { value: data.memory.used }),
                    total: t("common.bbytes", { value: data.memory.total }),
                  })
                : undefined
            }
            value={
              data.memory?.percent === null
                ? "-"
                : t("common.percent", { value: data.memory.percent, maximumFractionDigits: 0 })
            }
          />
          {uptimeDays !== null && (
            <SystemRow
              title={t("dashboard.cards.unraid.uptime")}
              subtitle={t("dashboard.cards.unraid.sinceReboot")}
              value={t("dashboard.cards.unraid.days", {
                value: t("common.number", { value: uptimeDays, maximumFractionDigits: 1 }),
              })}
            />
          )}
        </div>
      </div>
    </ServiceCard>
  );
}
