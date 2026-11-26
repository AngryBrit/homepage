import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ServiceCard, Stat, StatGrid } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const MAX_SESSIONS = 3;

function count(t, value) {
  if (value === undefined || value === null || value === "") return null;
  return t("common.number", { value: Number(value) });
}

// "Title · Subtitle · user": episodes lead with the show, tracks with the song.
export function plexSessionLine(session) {
  let parts;
  if (session.type === "episode") parts = [session.grandparentTitle, session.title];
  else if (session.type === "track") parts = [session.title, session.grandparentTitle];
  else parts = [session.title];
  return [...parts, session.user].filter(Boolean).join(" · ");
}

export default function PlexCard({ service, widget, id, health }) {
  const { t } = useTranslation();
  const { data, error } = useWidgetAPI(widget, "unified", { refreshInterval: 5000 });
  const { status } = useCardStatus(id, service.name, { error, data, health });

  const sessions = (data?.sessions ?? []).filter((session) => session?.title).slice(0, MAX_SESSIONS);

  return (
    <ServiceCard service={service} status={status}>
      {error ? (
        <ErrorNote error={error} />
      ) : (
        <>
          <StatGrid cols={2}>
            <Stat value={data ? count(t, data.streams) : undefined} label={t("plex.streams")} />
            <Stat value={data ? count(t, data.movies) : undefined} label={t("plex.movies")} />
            <Stat value={data ? count(t, data.tv) : undefined} label={t("plex.tv")} />
            <Stat value={data ? count(t, data.albums) : undefined} label={t("plex.albums")} />
          </StatGrid>
          {sessions.map((session, index) => {
            const line = plexSessionLine(session);
            return (
              <Note key={`${line}-${index}`} tone="ok" title={line}>
                <div className="truncate">{line}</div>
              </Note>
            );
          })}
        </>
      )}
    </ServiceCard>
  );
}
