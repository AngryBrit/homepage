import Block from "components/services/widget/block";
import Container from "components/services/widget/container";
import { useTranslation } from "next-i18next/pages";

import useWidgetAPI from "utils/proxy/use-widget-api";

// personastate values from the Steam Web API
export const PERSONA_STATES = ["offline", "online", "busy", "away", "snooze", "trade", "play"];

export function personaState(player) {
  return PERSONA_STATES[player?.personastate] ?? "offline";
}

export default function Component({ service }) {
  const { t } = useTranslation();
  const { widget } = service;

  const { data: summary, error: summaryError } = useWidgetAPI(widget, "summary");
  const { data: recent, error: recentError } = useWidgetAPI(widget, "recent");

  if (summaryError || recentError) {
    return <Container service={service} error={summaryError ?? recentError} />;
  }

  const player = summary?.response?.players?.[0];

  if (!summary || !recent) {
    return (
      <Container service={service}>
        <Block label="steam.status" />
        <Block label="steam.playing" />
        <Block label="steam.games" />
        <Block label="steam.hours" />
      </Container>
    );
  }

  const games = recent?.response?.games ?? [];
  const minutes = games.reduce((sum, game) => sum + (game.playtime_2weeks ?? 0), 0);

  return (
    <Container service={service}>
      <Block label="steam.status" value={t(`steam.${personaState(player)}`)} />
      <Block label="steam.playing" value={player?.gameextrainfo ?? t("steam.nothing")} />
      <Block label="steam.games" value={t("common.number", { value: games.length })} />
      <Block label="steam.hours" value={t("common.number", { value: minutes / 60, maximumFractionDigits: 1 })} />
    </Container>
  );
}
