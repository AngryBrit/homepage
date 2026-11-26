import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ServiceCard, Stat, StatGrid } from "../ui";

import useCurrentTime from "utils/hooks/use-current-time";
import useWidgetAPI from "utils/proxy/use-widget-api";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

// Failed logins in the last 24h, computed the same way as the classic widget.
function failedLast24h({ isV2, failedData, eventsData, currentTime }) {
  if (isV2) {
    if (!eventsData) return undefined;
    const events = Array.isArray(eventsData) ? eventsData : [];
    return events.reduce((total, e) => (e?.action === "login_failed" && e?.count ? total + e.count : total), 0);
  }
  if (!failedData || currentTime === null) return undefined;
  const yesterday = currentTime - DAY;
  return (Array.isArray(failedData) ? failedData : []).reduce(
    (total, current) => (current.x_cord >= yesterday ? total + current.y_cord : total),
    0,
  );
}

export default function AuthentikCard({ service, widget, id, health }) {
  const { t } = useTranslation();
  const currentTime = useCurrentTime();
  const isV2 = widget.version === 2;

  // Same endpoints as the classic widget so SWR dedupes the requests.
  const { data: usersData, error: usersError } = useWidgetAPI(widget, "users");
  const { data: failedData, error: failedError } = useWidgetAPI(widget, isV2 ? "" : "login_failed");
  const { data: eventsData, error: eventsError } = useWidgetAPI(widget, isV2 ? "datav2" : "");
  // Extra dashboard-only endpoints; failures here don't take the card down.
  const { data: versionData } = useWidgetAPI(widget, "version", undefined, { refreshInterval: HOUR });
  const { data: outpostsData, error: outpostsError } = useWidgetAPI(widget, "outposts");

  const error = usersError ?? failedError ?? eventsError;
  const failed = failedLast24h({ isV2, failedData, eventsData, currentTime });
  const data = usersData && failed !== undefined ? usersData : undefined;

  const current = versionData?.version_current;
  const latest = versionData?.version_latest;
  const outdated = versionData?.outdated === true;
  const outpostsOutdated = versionData?.outpost_outdated === true;

  const updateMessage = outdated
    ? latest
      ? t("dashboard.cards.authentik.updateAvailable", { version: latest })
      : t("dashboard.cards.authentik.updateAvailableNoVersion")
    : null;
  const outpostMessage = outpostsOutdated ? t("dashboard.cards.authentik.outpostsOutdated") : null;

  const { status } = useCardStatus(id, service.name, {
    error,
    data,
    warnings: [updateMessage, outpostMessage],
    health,
  });

  const description = [service.description || t("dashboard.cards.authentik.sso"), current].filter(Boolean).join(" · ");

  let outposts;
  if (outpostsError) outposts = null;
  else if (outpostsData) outposts = outpostsData.pagination?.count ?? null;

  return (
    <ServiceCard service={{ ...service, description }} status={status}>
      {error ? (
        <ErrorNote error={error} />
      ) : (
        <>
          <StatGrid cols={3}>
            <Stat
              value={usersData ? t("common.number", { value: usersData.pagination?.count ?? 0 }) : undefined}
              label={t("authentik.users")}
            />
            <Stat
              value={outposts === undefined || outposts === null ? outposts : t("common.number", { value: outposts })}
              label={t("dashboard.cards.authentik.outposts")}
            />
            <Stat
              value={failed === undefined ? undefined : t("common.number", { value: failed })}
              label={t("dashboard.cards.authentik.failed")}
              title={t("authentik.failedLoginsLast24H")}
              tone={failed > 0 ? "warn" : undefined}
            />
          </StatGrid>
          {updateMessage && <Note tone="warn">{updateMessage}</Note>}
          {outpostMessage && <Note tone="warn">{outpostMessage}</Note>}
        </>
      )}
    </ServiceCard>
  );
}
