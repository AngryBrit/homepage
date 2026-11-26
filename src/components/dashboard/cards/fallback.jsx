import Widget from "components/services/widget";
import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { Note, ServiceCard, Stat, StatGrid } from "../ui";

// Used for services whose widget has no dashboard design yet, or no widget at all.
// Widgets render with their normal blocks (restyled by dashboard.css); services
// with only a ping / siteMonitor / container check get latency + status tiles.
export default function FallbackCard({ service, id, health }) {
  const { t } = useTranslation();
  const widgets = service.widgets ?? [];
  const { status, message } = useCardStatus(id, service.name, {
    data: health.configured ? undefined : null,
    health,
  });

  const showChecks = widgets.length === 0 && (service.siteMonitor || service.ping);

  return (
    <ServiceCard service={service} status={status}>
      {widgets.map((widget) => (
        <div key={widget.index} className="dash-widget-blocks">
          <Widget widget={widget} service={service} />
        </div>
      ))}

      {showChecks && (
        <StatGrid cols={3}>
          <Stat
            value={
              health.latency === undefined
                ? health.status === "offline"
                  ? null
                  : undefined
                : Math.round(health.latency)
            }
            unit={t("dashboard.units.ms")}
            label={t("dashboard.health.latency")}
          />
          {service.siteMonitor ? (
            <Stat
              value={health.httpStatus ?? (health.status === "offline" ? null : undefined)}
              label={t("dashboard.health.status")}
              tone={health.httpStatus > 403 ? "bad" : undefined}
            />
          ) : (
            <Stat
              value={health.status === "unknown" ? undefined : t(`dashboard.status.${health.status}`)}
              label={t("dashboard.health.status")}
            />
          )}
          <Stat
            value={health.uptime === null || health.uptime === undefined ? undefined : Math.round(health.uptime)}
            unit="%"
            label={t("dashboard.health.uptime")}
            title={t("dashboard.health.uptimeHint")}
          />
        </StatGrid>
      )}

      {health.containerState && widgets.length === 0 && !showChecks && (
        <Note tone={status === "online" ? "ok" : "bad"}>
          {t("dashboard.health.container", { state: health.containerState })}
        </Note>
      )}

      {message && status !== "online" && widgets.length > 0 && <Note tone="warn">{message}</Note>}
    </ServiceCard>
  );
}
