import classNames from "classnames";
import ResolvedIcon from "components/resolvedicon";
import { useTranslation } from "next-i18next/pages";
import { useContext } from "react";
import { SettingsContext } from "utils/contexts/settings";

import { STATUS } from "./status-context";

const TONE_TEXT = {
  ok: "text-(--dash-ok)",
  warn: "text-(--dash-warn)",
  bad: "text-(--dash-bad)",
  info: "text-(--dash-info)",
  muted: "text-(--dash-muted)",
};

const TONE_BG = {
  ok: "bg-(--dash-ok)",
  warn: "bg-(--dash-warn)",
  bad: "bg-(--dash-bad)",
  info: "bg-(--dash-info)",
  accent: "bg-(--dash-accent)",
  muted: "bg-(--dash-faint)",
};

const TONE_BORDER = {
  ok: "border-l-(--dash-ok)",
  warn: "border-l-(--dash-warn)",
  bad: "border-l-(--dash-bad)",
  info: "border-l-(--dash-info)",
  muted: "border-l-(--dash-faint)",
};

export const STATUS_TONE = {
  [STATUS.ONLINE]: "ok",
  [STATUS.ATTENTION]: "warn",
  [STATUS.OFFLINE]: "bad",
  [STATUS.UNKNOWN]: "muted",
};

export function Dot({ tone = "ok", className }) {
  return <span className={classNames("inline-block h-2 w-2 shrink-0 rounded-full", TONE_BG[tone], className)} />;
}

export function StatusBadge({ status, label }) {
  const { t } = useTranslation();
  const tone = STATUS_TONE[status] ?? "muted";
  const text = label ?? t(`dashboard.status.${status ?? STATUS.UNKNOWN}`);

  return (
    <span className="dash-status inline-flex items-center gap-1.5 text-xs text-(--dash-muted) whitespace-nowrap">
      <Dot tone={tone} className={status === STATUS.UNKNOWN ? "animate-pulse" : ""} />
      {text}
    </span>
  );
}

export function Panel({ className, children, ...props }) {
  return (
    <div
      className={classNames(
        "dash-card relative flex h-full flex-col rounded-2xl border border-(--dash-card-border) bg-(--dash-card) p-4 sm:p-5",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function ServiceIcon({ icon }) {
  if (!icon) return null;
  return (
    <div className="dash-icon flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-(--dash-tile) p-1.5">
      <ResolvedIcon icon={icon} width={28} height={28} />
    </div>
  );
}

// Title row shared by every card: icon, name/description and a right-hand slot.
// wrapAside: let a wide aside (e.g. chart controls) drop below the title on narrow screens
export function CardHeader({ service, icon, name, description, aside, wrapAside = false }) {
  const { settings } = useContext(SettingsContext);
  const href = service?.href && service.href !== "#" ? service.href : null;
  const title = name ?? service?.name;
  const subtitle = description ?? service?.description;

  const titleBlock = (
    <div className="min-w-0">
      <div className="truncate text-base font-semibold leading-tight text-(--dash-text)">{title}</div>
      {subtitle && <div className="truncate text-xs text-(--dash-muted) mt-0.5">{subtitle}</div>}
    </div>
  );

  return (
    <div
      className={classNames(
        "dash-card-header flex items-start gap-3",
        wrapAside && "flex-wrap [&>*:first-child]:min-w-48",
      )}
    >
      {href ? (
        <a
          href={href}
          target={service.target ?? settings?.target ?? "_blank"}
          rel="noreferrer"
          className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-90"
        >
          <ServiceIcon icon={icon ?? service?.icon} />
          {titleBlock}
        </a>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <ServiceIcon icon={icon ?? service?.icon} />
          {titleBlock}
        </div>
      )}
      {aside && <div className="shrink-0 pt-1">{aside}</div>}
    </div>
  );
}

// Standard service card: header with status badge, then body.
export function ServiceCard({ service, status, statusLabel, aside, wrapAside, className, children }) {
  return (
    <Panel className={classNames("gap-4", className)} data-service={service?.name}>
      <CardHeader
        service={service}
        wrapAside={wrapAside}
        aside={aside ?? <StatusBadge status={status} label={statusLabel} />}
      />
      {children}
    </Panel>
  );
}

const GRID_COLS = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
};

export function StatGrid({ cols = 2, className, children }) {
  return <div className={classNames("grid gap-2", GRID_COLS[cols] ?? GRID_COLS[2], className)}>{children}</div>;
}

// A number tile. value === undefined renders a loading skeleton.
export function Stat({ value, unit, label, tone, size = "md", title }) {
  const loading = value === undefined;
  return (
    <div
      className="dash-stat min-w-0 rounded-xl bg-(--dash-tile) px-3 py-2.5"
      title={title ?? (typeof label === "string" ? label : undefined)}
    >
      <div
        className={classNames(
          "truncate font-semibold leading-tight",
          size === "lg" ? "text-xl" : "text-lg",
          tone ? TONE_TEXT[tone] : "text-(--dash-text)",
        )}
      >
        {loading ? (
          <span className="inline-block h-5 w-10 animate-pulse rounded bg-(--dash-track) align-middle" />
        ) : (
          <>
            {value ?? "-"}
            {unit && value !== null && <span className="ml-1 text-xs font-normal text-(--dash-muted)">{unit}</span>}
          </>
        )}
      </div>
      <div className="truncate text-xs text-(--dash-muted) mt-0.5">{label}</div>
    </div>
  );
}

// Message row with a coloured left edge, e.g. a health warning or now playing.
export function Note({ tone = "ok", children, title }) {
  return (
    <div
      className={classNames(
        "dash-note rounded-lg border border-l-[3px] border-(--dash-card-border) bg-(--dash-card) px-3 py-2 text-xs leading-snug text-(--dash-text)",
        TONE_BORDER[tone],
      )}
      title={title}
    >
      {children}
    </div>
  );
}

export function Bar({ value, tone = "accent", className, height = "h-1.5" }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={classNames("w-full overflow-hidden rounded-full bg-(--dash-track)", height, className)}>
      <div className={classNames("h-full rounded-full transition-all", TONE_BG[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

// Label + value on one line with a bar underneath (downloads, playtime, pools).
export function ProgressRow({ label, right, value, tone = "accent", className }) {
  return (
    <div className={classNames("dash-progress", className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="truncate text-(--dash-text)">{label}</span>
        {right !== undefined && <span className="shrink-0 font-semibold text-(--dash-text)">{right}</span>}
      </div>
      <Bar value={value} tone={tone} />
    </div>
  );
}

export function SectionLabel({ children, className }) {
  return <div className={classNames("text-xs text-(--dash-muted)", className)}>{children}</div>;
}

export function Skeleton({ className }) {
  return <div className={classNames("animate-pulse rounded-lg bg-(--dash-tile)", className)} />;
}

export function ErrorNote({ error }) {
  const { t } = useTranslation();
  const message = error?.message ?? (typeof error === "string" ? error : t("dashboard.error"));
  return (
    <Note tone="bad" title={typeof error?.data === "string" ? error.data : undefined}>
      {t("dashboard.unreachable")}
      {message ? ` · ${message}` : ""}
    </Note>
  );
}
