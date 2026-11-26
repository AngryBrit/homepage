import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ServiceCard, Stat, StatGrid } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const MAX_NOTES = 2;
const HEALTH_TONE = { warning: "warn", error: "bad" };

// Warning and error items from an *arr /api/v3/health response, errors first.
export function healthProblems(health) {
  if (!Array.isArray(health)) return [];
  return health
    .filter((item) => HEALTH_TONE[item?.type] && item.message)
    .sort((a, b) => (a.type === b.type ? 0 : a.type === "error" ? -1 : 1))
    .map((item, index) => ({
      key: `health-${item.source ?? index}-${index}`,
      tone: HEALTH_TONE[item.type],
      text: item.message,
    }));
}

// Shared by the Sonarr and Radarr cards: up to two problem notes plus "+N more",
// or a quiet "all healthy" note once everything has loaded.
export function ArrNotes({ problems, loaded, cardName }) {
  const { t } = useTranslation();
  if (!loaded) return null;

  if (problems.length === 0) {
    return <Note tone="ok">{t(`dashboard.cards.${cardName}.healthy`)}</Note>;
  }

  const shown = problems.slice(0, MAX_NOTES);
  const hidden = problems.length - shown.length;

  return (
    <div className="flex flex-col gap-2">
      {shown.map((problem) => (
        <Note key={problem.key} tone={problem.tone} title={problem.text}>
          {problem.text}
        </Note>
      ))}
      {hidden > 0 && (
        <div className="text-xs text-(--dash-muted)">{t(`dashboard.cards.${cardName}.more`, { count: hidden })}</div>
      )}
    </div>
  );
}

export function formatCount(t, value) {
  if (value === undefined) return undefined;
  if (value === null || !Number.isFinite(Number(value))) return null;
  return t("common.number", { value });
}

export default function SonarrCard({ service, widget, id, health }) {
  const { t } = useTranslation();

  const { data: wantedData, error: wantedError } = useWidgetAPI(widget, "wanted/missing");
  const { data: queuedData, error: queuedError } = useWidgetAPI(widget, "queue");
  const { data: seriesData, error: seriesError } = useWidgetAPI(widget, "series");
  const { data: healthData, error: healthError } = useWidgetAPI(widget, "health");

  const error = wantedError ?? queuedError ?? seriesError ?? healthError;
  const loaded = Boolean(wantedData && queuedData && seriesData && healthData);
  const problems = healthProblems(healthData);

  const { status } = useCardStatus(id, service.name, {
    error,
    data: loaded ? { wantedData, queuedData, seriesData, healthData } : undefined,
    warnings: problems.map((problem) => problem.text),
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
              value={seriesData === undefined ? undefined : formatCount(t, seriesData?.length)}
              label={t("sonarr.series")}
            />
            <Stat
              value={wantedData === undefined ? undefined : formatCount(t, wantedData?.totalRecords)}
              label={t("sonarr.wanted")}
            />
            <Stat
              value={queuedData === undefined ? undefined : formatCount(t, queuedData?.totalRecords)}
              label={t("sonarr.queued")}
            />
          </StatGrid>
          <ArrNotes problems={problems} loaded={loaded} cardName="sonarr" />
        </>
      )}
    </ServiceCard>
  );
}
