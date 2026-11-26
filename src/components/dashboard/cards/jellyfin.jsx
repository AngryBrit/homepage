import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ServiceCard, Stat, StatGrid } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const MAX_SESSIONS = 3;

function pad(value) {
  return value.toString().padStart(2, "0");
}

// "Title · user"; episodes lead with the series, music with the artist.
export function sessionLine(session, { enableUser, showEpisodeNumber }) {
  const { Name, SeriesName, Type, ParentIndexNumber, IndexNumber, AlbumArtist } = session.NowPlayingItem ?? {};
  let parts;
  if (Type === "Episode") {
    const number =
      showEpisodeNumber && (ParentIndexNumber || IndexNumber)
        ? `${ParentIndexNumber ? `S${pad(ParentIndexNumber)}` : ""}${IndexNumber ? `E${pad(IndexNumber)}` : ""}`
        : null;
    parts = [SeriesName, number, Name];
  } else if (Type === "Audio") {
    parts = [Name, AlbumArtist];
  } else {
    parts = [Name];
  }
  if (enableUser) parts.push(session.UserName);
  return parts.filter(Boolean).join(" · ");
}

// Handles both jellyfin and emby widgets: same session/count payloads.
export default function JellyfinCard({ service, widget, id, health }) {
  const { t } = useTranslation();
  const prefix = widget.type === "emby" ? "emby" : "jellyfin";
  const useV2 = widget.type === "jellyfin" && (widget.version ?? 1) === 2;
  const enableNowPlaying = widget.enableNowPlaying ?? true;
  const enableUser = !!widget.enableUser;
  const showEpisodeNumber = !!widget.showEpisodeNumber;

  const { data: sessionsData, error: sessionsError } = useWidgetAPI(
    widget,
    enableNowPlaying ? (useV2 ? "SessionsV2" : "Sessions") : "",
    { refreshInterval: enableNowPlaying ? 5000 : undefined },
  );
  const { data: countData, error: countError } = useWidgetAPI(widget, useV2 ? "CountV2" : "Count", {
    refreshInterval: 60000,
  });

  const error = sessionsError ?? countError;
  const loaded = countData && (!enableNowPlaying || sessionsData);
  const { status } = useCardStatus(id, service.name, { error, data: loaded ? countData : undefined, health });

  const playing = Array.isArray(sessionsData) ? sessionsData.filter((session) => session?.NowPlayingItem) : [];

  let streams;
  if (!enableNowPlaying) streams = null;
  else if (sessionsData) streams = t("common.number", { value: playing.length });

  const number = (value) => {
    if (!countData) return undefined;
    return value === undefined || value === null ? null : t("common.number", { value });
  };

  return (
    <ServiceCard service={service} status={status}>
      {error ? (
        <ErrorNote error={error} />
      ) : (
        <>
          <StatGrid cols={2}>
            <Stat value={streams} label={t("dashboard.cards.jellyfin.streams")} />
            <Stat value={number(countData?.MovieCount)} label={t(`${prefix}.movies`)} />
            <Stat value={number(countData?.SeriesCount)} label={t(`${prefix}.series`)} />
            <Stat value={number(countData?.EpisodeCount)} label={t(`${prefix}.episodes`)} />
          </StatGrid>
          {playing.slice(0, MAX_SESSIONS).map((session, index) => {
            const line = sessionLine(session, { enableUser, showEpisodeNumber });
            return (
              <Note key={session.Id ?? index} tone="ok" title={line}>
                <div className="truncate">{line}</div>
              </Note>
            );
          })}
        </>
      )}
    </ServiceCard>
  );
}
