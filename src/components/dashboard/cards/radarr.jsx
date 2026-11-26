import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, ServiceCard, Stat, StatGrid } from "../ui";

import { ArrNotes, formatCount, healthProblems } from "./sonarr";

import useWidgetAPI from "utils/proxy/use-widget-api";

const QUEUE_TONE = { warning: "warn", error: "bad" };

// Queue items Radarr couldn't import, as "<movie>: <first status message>".
export function queueProblems(issues, movies) {
  if (!Array.isArray(issues)) return [];
  return issues
    .filter((item) => QUEUE_TONE[item?.trackedDownloadStatus])
    .map((item, index) => {
      const title = movies?.find((movie) => movie.id === item.movieId)?.title ?? item.title;
      const text = [title, item.message].filter(Boolean).join(": ");
      return {
        key: `queue-${item.id ?? index}`,
        tone: QUEUE_TONE[item.trackedDownloadStatus],
        text,
      };
    })
    .filter((item) => item.text);
}

export default function RadarrCard({ service, widget, id, health }) {
  const { t } = useTranslation();

  const { data: moviesData, error: moviesError } = useWidgetAPI(widget, "movie");
  const { data: queuedData, error: queuedError } = useWidgetAPI(widget, "queue/status");
  const { data: issuesData, error: issuesError } = useWidgetAPI(widget, "queue/issues");
  const { data: healthData, error: healthError } = useWidgetAPI(widget, "health");

  const error = moviesError ?? queuedError ?? issuesError ?? healthError;
  const loaded = Boolean(moviesData && queuedData && issuesData && healthData);
  const problems = [...healthProblems(healthData), ...queueProblems(issuesData, moviesData?.all)];

  const { status } = useCardStatus(id, service.name, {
    error,
    data: loaded ? { moviesData, queuedData, issuesData, healthData } : undefined,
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
              value={moviesData === undefined ? undefined : formatCount(t, moviesData?.have)}
              label={t("radarr.movies")}
            />
            <Stat
              value={moviesData === undefined ? undefined : formatCount(t, moviesData?.wanted)}
              label={t("radarr.wanted")}
            />
            <Stat
              value={queuedData === undefined ? undefined : formatCount(t, queuedData?.totalCount)}
              label={t("radarr.queued")}
            />
          </StatGrid>
          <ArrNotes problems={problems} loaded={loaded} cardName="radarr" />
        </>
      )}
    </ServiceCard>
  );
}
