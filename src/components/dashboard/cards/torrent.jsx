import { useTranslation } from "next-i18next/pages";

import { useCardStatus } from "../status-context";
import { ErrorNote, Note, ProgressRow, ServiceCard, Stat, StatGrid } from "../ui";

import useWidgetAPI from "utils/proxy/use-widget-api";

const MAX_PROGRESS_ROWS = 2;

const QBIT_DOWNLOADING = ["downloading", "forcedDL", "metaDL", "forcedMetaDL", "stalledDL"];
const QBIT_SEEDING = ["uploading", "forcedUP", "stalledUP"];
const QBIT_ERRORED = ["error", "missingFiles"];

// Normalise deluge and qbittorrent payloads to one shape; progress is 0-100.
export function normaliseTorrents(type, data) {
  if (!data) return null;
  if (type === "qbittorrent") {
    return (Array.isArray(data) ? data : []).map((torrent) => ({
      name: torrent.name,
      progress: (Number(torrent.progress) || 0) * 100,
      downloadRate: Number(torrent.dlspeed) || 0,
      uploadRate: Number(torrent.upspeed) || 0,
      downloading: QBIT_DOWNLOADING.includes(torrent.state),
      seeding: QBIT_SEEDING.includes(torrent.state),
      errored: QBIT_ERRORED.includes(torrent.state),
      stalled: torrent.state === "stalledDL",
    }));
  }
  return Object.values(data.torrents ?? {}).map((torrent) => ({
    name: torrent.name,
    progress: Number(torrent.progress) || 0,
    downloadRate: Number(torrent.download_payload_rate) || 0,
    uploadRate: Number(torrent.upload_payload_rate) || 0,
    downloading: torrent.state === "Downloading",
    seeding: torrent.state === "Seeding",
    errored: torrent.state === "Error",
    stalled: false,
  }));
}

// "5.2 MB/s" -> ["5.2", "MB/s"] so the unit can sit smaller next to the value.
function splitRate(formatted) {
  const text = String(formatted);
  const space = text.lastIndexOf(" ");
  return space > 0 ? [text.slice(0, space), text.slice(space + 1)] : [text, undefined];
}

export default function TorrentCard({ service, widget, id, health }) {
  const { t } = useTranslation();
  const isQbit = widget.type === "qbittorrent";
  const { data, error } = useWidgetAPI(widget, isQbit ? "torrents" : undefined);

  const torrents = normaliseTorrents(widget.type, data);
  const errored = torrents?.filter((torrent) => torrent.errored).length ?? 0;
  const stalled = torrents?.filter((torrent) => torrent.stalled).length ?? 0;
  const warnings = [
    errored ? t("dashboard.cards.torrent.errored", { count: errored }) : null,
    stalled ? t("dashboard.cards.torrent.stalled", { count: stalled }) : null,
  ];

  const { status } = useCardStatus(id, service.name, { error, data, warnings, health });

  let download = [undefined];
  let upload = [undefined];
  let downloading;
  let seeding;
  let active = [];
  if (torrents) {
    const rateKey = isQbit ? "common.bibyterate" : "common.byterate";
    const sum = (field) => torrents.reduce((total, torrent) => total + torrent[field], 0);
    download = splitRate(t(rateKey, { value: sum("downloadRate"), decimals: 1 }));
    upload = splitRate(t(rateKey, { value: sum("uploadRate"), decimals: 1 }));
    downloading = t("common.number", { value: torrents.filter((torrent) => torrent.downloading).length });
    seeding = t("common.number", { value: torrents.filter((torrent) => torrent.seeding).length });
    active = torrents
      .filter((torrent) => torrent.downloading && torrent.progress < 100)
      .sort((a, b) => b.progress - a.progress)
      .slice(0, MAX_PROGRESS_ROWS);
  }

  const labelPrefix = isQbit ? "qbittorrent" : "deluge";
  const warningText = warnings.filter(Boolean).join(" · ");

  return (
    <ServiceCard service={service} status={status}>
      {error ? (
        <ErrorNote error={error} />
      ) : (
        <>
          <StatGrid cols={2}>
            <Stat value={download[0]} unit={download[1]} label={t(`${labelPrefix}.download`)} />
            <Stat value={upload[0]} unit={upload[1]} label={t(`${labelPrefix}.upload`)} />
            <Stat value={downloading} label={t("dashboard.cards.torrent.downloading")} />
            <Stat value={seeding} label={t("dashboard.cards.torrent.seeding")} />
          </StatGrid>
          {active.length > 0 && (
            <div className="flex flex-col gap-3">
              {active.map((torrent, index) => (
                <ProgressRow
                  key={`${torrent.name}-${index}`}
                  label={torrent.name}
                  right={t("common.percent", { value: Math.floor(torrent.progress), maximumFractionDigits: 0 })}
                  value={torrent.progress}
                />
              ))}
            </div>
          )}
          {warningText && <Note tone="warn">{warningText}</Note>}
        </>
      )}
    </ServiceCard>
  );
}
