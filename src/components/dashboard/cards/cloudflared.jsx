import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ServiceCard, Stat, StatGrid } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

// Cloudflare tunnel states: healthy, degraded, down, inactive.
const STATE_TONE = { healthy: "ok", degraded: "warn", down: "bad", inactive: "bad" };

export default function CloudflaredCard({ service, widget, id, health }) {
  const { t } = useTranslation();

  // Same endpoints as the classic widget so SWR dedupes the requests.
  const { data: statsData, error: statsError } = useWidgetAPI(widget, "cfd_tunnel");
  const { data: connectionsData, error: connectionsError } = useWidgetAPI(widget, "connections");

  const apiError = statsError ?? connectionsError;
  const tunnel = statsData?.result;
  const state = typeof tunnel?.status === "string" ? tunnel.status.toLowerCase() : undefined;
  const stateLabel = state
    ? t(`dashboard.cards.cloudflared.state.${state}`, {
        defaultValue: state.charAt(0).toUpperCase() + state.slice(1),
      })
    : undefined;

  // Edge connections: the tunnel object lists them; fall back to the connectors' conns.
  const connectorConns = Array.isArray(connectionsData?.result)
    ? connectionsData.result.flatMap((connector) => connector?.conns ?? [])
    : undefined;
  const edgeList = Array.isArray(tunnel?.connections) ? tunnel.connections : connectorConns;
  const edges = tunnel ? (edgeList?.length ?? 0) : undefined;

  const colos = edgeList ? [...new Set(edgeList.map((c) => c?.colo_name).filter(Boolean))] : undefined;
  const originIP =
    connectorConns?.find((c) => c?.origin_ip)?.origin_ip ?? edgeList?.find((c) => c?.origin_ip)?.origin_ip;
  const version =
    edgeList?.find((c) => c?.client_version)?.client_version ??
    (Array.isArray(connectionsData?.result) ? connectionsData.result.find((c) => c?.version)?.version : undefined);

  const down = state === "down" || state === "inactive";
  const { status } = useCardStatus(id, service.name, {
    error: apiError ?? (down ? stateLabel : undefined),
    data: tunnel,
    warnings: [state === "degraded" ? stateLabel : null],
    health,
  });

  const description = [service.description || t("dashboard.cards.cloudflared.tunnel"), version]
    .filter(Boolean)
    .join(" · ");

  let coloValue;
  if (colos !== undefined) coloValue = colos.length ? colos.join(", ") : null;
  else if (tunnel) coloValue = null;

  let originValue;
  if (connectionsData) originValue = originIP ?? null;
  else if (connectionsError) originValue = null;

  return (
    <ServiceCard service={{ ...service, description }} status={status}>
      {apiError ? (
        <ErrorNote error={apiError} />
      ) : (
        <>
          <StatGrid cols={3}>
            <Stat
              value={edges === undefined ? undefined : t("common.number", { value: edges })}
              label={t("dashboard.cards.cloudflared.edges")}
            />
            <Stat value={coloValue} label={t("dashboard.cards.cloudflared.colos")} title={colos?.join(", ")} />
            <Stat value={originValue} label={t("cloudflared.origin_ip")} title={originIP} />
          </StatGrid>
          {stateLabel && (
            <Note tone={STATE_TONE[state] ?? "info"}>
              {stateLabel} · {t("dashboard.cards.cloudflared.edgeConnections", { count: edges ?? 0 })}
            </Note>
          )}
        </>
      )}
    </ServiceCard>
  );
}
