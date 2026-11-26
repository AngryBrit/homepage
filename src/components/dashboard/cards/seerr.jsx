import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ServiceCard, Stat, StatGrid } from "../ui";

import { formatCount } from "./sonarr";

import useWidgetAPI from "utils/proxy/use-widget-api";

// Seerr, Jellyseerr and Overseerr all share the seerr widget's request/count mapping.
export default function SeerrCard({ service, widget, id, health }) {
  const { t } = useTranslation();

  const { data, error } = useWidgetAPI(widget, "request/count");

  const pending = Number(data?.pending) || 0;
  const pendingMessage = data && pending > 0 ? t("dashboard.cards.seerr.pendingApproval", { count: pending }) : null;

  const { status } = useCardStatus(id, service.name, {
    error,
    data,
    warnings: [pendingMessage],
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
              value={data === undefined ? undefined : formatCount(t, data?.pending)}
              label={t("seerr.pending")}
              tone={pending > 0 ? "warn" : undefined}
            />
            <Stat
              value={data === undefined ? undefined : formatCount(t, data?.processing)}
              label={t("seerr.processing")}
            />
            <Stat
              value={data === undefined ? undefined : formatCount(t, data?.available)}
              label={t("seerr.available")}
            />
          </StatGrid>
          {pendingMessage && <Note tone="warn">{pendingMessage}</Note>}
        </>
      )}
    </ServiceCard>
  );
}
