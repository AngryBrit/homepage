import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ServiceCard, Stat, StatGrid } from "../ui";

import { formatCount } from "./sonarr";

import useWidgetAPI from "utils/proxy/use-widget-api";

// /api/v1/indexerstatus lists indexers Prowlarr has disabled after repeated failures.
export function failingIndexerNames(statuses, indexers) {
  if (!Array.isArray(statuses)) return [];
  return statuses.map(
    (status) =>
      (Array.isArray(indexers) ? indexers.find((indexer) => indexer.id === status.indexerId)?.name : null) ??
      `#${status.indexerId}`,
  );
}

export default function ProwlarrCard({ service, widget, id, health }) {
  const { t } = useTranslation();

  const { data: indexerData, error: indexerError } = useWidgetAPI(widget, "indexer");
  const { data: statusData, error: statusError } = useWidgetAPI(widget, "indexerstatus");

  const error = indexerError ?? statusError;
  const loaded = Boolean(indexerData && statusData);
  const indexers = Array.isArray(indexerData) ? indexerData : null;
  const failing = failingIndexerNames(statusData, indexers);
  const failingMessage =
    loaded && failing.length
      ? t("dashboard.cards.prowlarr.failingIndexers", { count: failing.length, names: failing.join(", ") })
      : null;

  const { status } = useCardStatus(id, service.name, {
    error,
    data: loaded ? { indexerData, statusData } : undefined,
    warnings: [failingMessage],
    health,
  });

  return (
    <ServiceCard service={service} status={status}>
      {error ? (
        <ErrorNote error={error} />
      ) : (
        <>
          <StatGrid cols={3}>
            <Stat
              value={indexerData === undefined ? undefined : formatCount(t, indexers?.length)}
              label={t("prowlarr.enableIndexers")}
            />
            <Stat
              value={indexerData === undefined ? undefined : formatCount(t, indexers?.filter((i) => i.enable).length)}
              label={t("dashboard.cards.prowlarr.enabled")}
            />
            <Stat
              value={statusData === undefined ? undefined : formatCount(t, failing.length)}
              label={t("dashboard.cards.prowlarr.failing")}
              tone={failing.length > 0 ? "warn" : undefined}
            />
          </StatGrid>
          {loaded &&
            (failingMessage ? (
              <Note tone="warn" title={failing.join(", ")}>
                {failingMessage}
              </Note>
            ) : (
              <Note tone="ok">{t("dashboard.cards.prowlarr.allHealthy")}</Note>
            ))}
        </>
      )}
    </ServiceCard>
  );
}
