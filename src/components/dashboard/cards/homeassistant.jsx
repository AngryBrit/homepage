import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, ServiceCard, Stat, StatGrid } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

function translateLabel(t, label) {
  if (typeof label !== "string") return String(label ?? "");
  const translated = t(label);
  return typeof translated === "string" ? translated : label;
}

// Home Assistant widget queries (people home, lights on, switches on, or `custom`
// templates/states) as tiles, plus the service's siteMonitor "HTTP check" tiles.
export default function HomeAssistantCard({ service, widget, id, health }) {
  const { t } = useTranslation();

  // Same endpoint and interval as the classic widget so SWR dedupes the requests.
  const { data, error } = useWidgetAPI(widget, null, { refreshInterval: 60000 });

  const { status } = useCardStatus(id, service.name, { error, data, health });

  const rows = Array.isArray(data) ? data.slice(0, 4) : [];
  const hasWidgetData = rows.length > 0;
  const showChecks = Boolean(service.siteMonitor);

  const description =
    service.description || (showChecks && !hasWidgetData ? t("dashboard.cards.homeassistant.httpCheck") : undefined);

  const offline = health.status === "offline";

  return (
    <ServiceCard service={{ ...service, description }} status={status}>
      {error && <ErrorNote error={error} />}

      {!error && (hasWidgetData || data === undefined) && (
        <StatGrid cols={data === undefined ? 3 : Math.min(rows.length, 4)}>
          {data === undefined
            ? [0, 1, 2].map((i) => <Stat key={i} value={undefined} label={" "} />)
            : rows.map((row) => (
                <Stat
                  key={`${row.label}`}
                  value={row.value === undefined || row.value === "" ? null : String(row.value).trim()}
                  label={translateLabel(t, row.label)}
                />
              ))}
        </StatGrid>
      )}

      {showChecks && (
        <StatGrid cols={3}>
          <Stat
            value={health.latency === undefined ? (offline ? null : undefined) : Math.round(health.latency)}
            unit={t("dashboard.units.ms")}
            label={t("dashboard.health.latency")}
          />
          <Stat
            value={health.httpStatus ?? (offline ? null : undefined)}
            label={t("dashboard.health.status")}
            tone={health.httpStatus > 403 ? "bad" : undefined}
          />
          <Stat
            value={health.uptime === null || health.uptime === undefined ? undefined : Math.round(health.uptime)}
            unit="%"
            label={t("dashboard.health.uptime")}
            title={t("dashboard.health.uptimeHint")}
          />
        </StatGrid>
      )}
    </ServiceCard>
  );
}
