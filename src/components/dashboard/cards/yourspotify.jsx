import { DateTime } from "luxon";
import { useTranslation } from "next-i18next/pages";
import { useMemo } from "react";

import { STATUS, useCardStatus } from "../status-context";
import { ErrorNote, ServiceCard, Skeleton, Stat, StatGrid } from "../ui";

import useCurrentTime from "utils/hooks/use-current-time";
import useWidgetAPI from "utils/proxy/use-widget-api";

const RANGES = ["day", "week", "month", "year", "all"];

// Same start dates as the classic widget.
function getStartDate(interval) {
  if (interval === "all") return "2006-04-23T00:00:00.000Z";
  const d = new Date();
  switch (interval) {
    case "day":
      d.setDate(d.getDate() - 1);
      break;
    case "week":
      d.setDate(d.getDate() - 7);
      break;
    case "month":
      d.setMonth(d.getMonth() - 1);
      break;
    case "year":
      d.setFullYear(d.getFullYear() - 1);
      break;
  }
  return d.toISOString();
}

function relativeTime(playedAt, now, locale) {
  if (!playedAt || !now) return null;
  const date = typeof playedAt === "number" ? DateTime.fromMillis(playedAt) : DateTime.fromISO(String(playedAt));
  if (!date.isValid) return null;
  return date.toRelative({ base: DateTime.fromMillis(Math.max(now, date.toMillis())), locale, style: "short" });
}

function TrackRow({ track, now, locale }) {
  return (
    <div className="dash-track flex items-center gap-3 min-w-0">
      {track.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={track.image} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" loading="lazy" />
      ) : (
        <div className="h-9 w-9 shrink-0 rounded-md bg-(--dash-tile)" />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-(--dash-text)">{track.name ?? "-"}</div>
        {track.artist && <div className="truncate text-xs text-(--dash-muted)">{track.artist}</div>}
      </div>
      <div className="shrink-0 text-xs text-(--dash-muted)">{relativeTime(track.playedAt, now, locale)}</div>
    </div>
  );
}

export default function YourSpotifyCard({ service, widget, id, health }) {
  const { t, i18n } = useTranslation();
  const now = useCurrentTime();

  const interval = RANGES.includes(widget?.interval) ? widget.interval : "week";
  const start = useMemo(() => getStartDate(interval), [interval]);
  const params = { timeSplit: "all", start };

  // Same endpoints and params as the classic widget.
  const { data: songs, error: songsError } = useWidgetAPI(widget, "songs", params);
  const { data: time, error: timeError } = useWidgetAPI(widget, "time", params);
  const { data: artists, error: artistsError } = useWidgetAPI(widget, "artists", params);
  // Dashboard-only: recent plays. Optional, so an error here only hides the list.
  const { data: recent, error: recentError } = useWidgetAPI(widget, "recent");

  const error = songsError ?? timeError ?? artistsError;
  const ready = [songs, time, artists].every((v) => v !== undefined && !Number.isNaN(Number(v)));

  const { status } = useCardStatus(id, service.name, { error, data: ready ? { songs } : undefined, health });

  const hours = ready ? Number(time) / 3_600_000 : undefined;
  const number = (value, digits = 0) => t("common.number", { value, maximumFractionDigits: digits });

  const tracks = Array.isArray(recent) ? recent.slice(0, 3) : [];
  const aside =
    error || status === STATUS.OFFLINE ? undefined : (
      <span className="text-xs text-(--dash-muted) whitespace-nowrap">
        {t(`dashboard.cards.yourspotify.range.${interval}`)}
      </span>
    );

  return (
    <ServiceCard service={service} status={status} aside={aside}>
      {error ? (
        <ErrorNote error={error} />
      ) : (
        <>
          <StatGrid cols={3}>
            <Stat value={ready ? number(Number(songs)) : undefined} label={t("yourspotify.songs")} />
            <Stat
              value={ready ? number(hours, hours < 10 ? 1 : 0) : undefined}
              unit={t("dashboard.cards.yourspotify.hoursUnit")}
              label={t("dashboard.cards.yourspotify.listened")}
            />
            <Stat value={ready ? number(Number(artists)) : undefined} label={t("yourspotify.artists")} />
          </StatGrid>

          {recent === undefined && !recentError && (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          )}

          {tracks.length > 0 && !recentError && (
            <div className="dash-tracks flex flex-col gap-2.5">
              {tracks.map((track, i) => (
                <TrackRow key={track.id ?? i} track={track} now={now} locale={i18n?.language} />
              ))}
            </div>
          )}
        </>
      )}
    </ServiceCard>
  );
}
