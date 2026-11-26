import { useTranslation } from "next-i18next/pages";
import { personaState } from "widgets/steam/component";

import { useCardStatus } from "../status-context";
import { CardHeader, Dot, ErrorNote, Panel, ProgressRow, SectionLabel, Skeleton } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const MAX_GAMES = 4;

function playtime(t, minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h > 0 ? t("dashboard.cards.steam.hoursMinutes", { h, m }) : t("dashboard.cards.steam.minutes", { m });
}

export default function SteamCard({ service, widget, id, health }) {
  const { t } = useTranslation();
  const { data: summary, error: summaryError } = useWidgetAPI(widget, "summary");
  const { data: recent, error: recentError } = useWidgetAPI(widget, "recent");
  const error = summaryError ?? recentError;
  const player = summary?.response?.players?.[0];

  // a player being offline isn't a fault; only API problems count
  const { status } = useCardStatus(id, service.name, {
    error: error ?? (summary && !player ? { message: t("dashboard.cards.steam.noPlayer") } : null),
    data: summary && recent ? summary : undefined,
    health,
  });

  const state = personaState(player);
  const description = player ? (
    <span className="flex items-center gap-1.5">
      <Dot tone={state === "offline" ? "muted" : "ok"} />
      {t(`steam.${state}`)}
      {" · "}
      {player.gameextrainfo
        ? t("dashboard.cards.steam.playingGame", { game: player.gameextrainfo })
        : t("dashboard.cards.steam.notInGame")}
    </span>
  ) : (
    service.description
  );

  const games = [...(recent?.response?.games ?? [])]
    .filter((g) => g.playtime_2weeks)
    .sort((a, b) => b.playtime_2weeks - a.playtime_2weeks)
    .slice(0, MAX_GAMES);
  const max = games[0]?.playtime_2weeks || 1;

  return (
    <Panel className="gap-4" data-service={service.name}>
      <CardHeader
        service={service}
        description={description}
        aside={status === "offline" ? <Dot tone="bad" /> : undefined}
      />
      {error && <ErrorNote error={error} />}
      {!error && !recent && <Skeleton className="h-32 w-full" />}
      {!error && recent && (
        <div className="space-y-3">
          <SectionLabel>{t("dashboard.cards.steam.lastTwoWeeks")}</SectionLabel>
          {games.length === 0 && (
            <div className="text-sm text-(--dash-muted)">{t("dashboard.cards.steam.noGames")}</div>
          )}
          {games.map((game) => (
            <ProgressRow
              key={game.appid}
              label={game.name}
              right={playtime(t, game.playtime_2weeks)}
              value={(game.playtime_2weeks / max) * 100}
            />
          ))}
        </div>
      )}
    </Panel>
  );
}
