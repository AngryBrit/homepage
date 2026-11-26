import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import classNames from "classnames";
import { useTranslation } from "next-i18next/pages";
import { useContext, useMemo } from "react";
import { MdDarkMode, MdLightMode } from "react-icons/md";
import { ThemeContext } from "utils/contexts/theme";

import { useLastUpdated, useNow } from "./clock";
import { STATUS, summariseStatuses, useDashboardStatuses } from "./status-context";
import { Dot, STATUS_TONE } from "./ui";

function ThemeButton() {
  const { t } = useTranslation();
  const { theme, setTheme } = useContext(ThemeContext);
  if (!theme) return null;
  const Icon = theme === "dark" ? MdDarkMode : MdLightMode;
  return (
    <button
      type="button"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="flex h-10 w-10 items-center justify-center rounded-full border border-(--dash-card-border) bg-(--dash-card) text-(--dash-text) hover:bg-(--dash-tile)"
      title={t("dashboard.toggleTheme")}
      aria-label={t("dashboard.toggleTheme")}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}

export function scrollToCard(id) {
  const el = typeof document !== "undefined" ? document.getElementById(id) : null;
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("dash-flash");
  setTimeout(() => el.classList.remove("dash-flash"), 1600);
}

function AttentionPill({ summary }) {
  const { t } = useTranslation();
  const count = summary.attention + summary.offline;
  const clear = count === 0;

  return (
    <Popover className="relative">
      <PopoverButton
        className={classNames(
          "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium focus:outline-none",
          clear
            ? "border border-(--dash-card-border) bg-(--dash-card) text-(--dash-muted)"
            : "bg-(--dash-accent) text-(--dash-accent-text) hover:brightness-110",
        )}
      >
        {clear ? t("dashboard.allClear") : t("dashboard.needsAttention")}
        {!clear && (
          <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1.5 text-xs font-semibold text-(--dash-accent)">
            {count}
          </span>
        )}
      </PopoverButton>
      {!clear && (
        <PopoverPanel
          anchor={{ to: "bottom end", gap: 8 }}
          className="dash z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-(--dash-card-border) bg-(--dash-card) p-2 shadow-xl"
        >
          {({ close }) => (
            <ul className="max-h-96 overflow-auto">
              {summary.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      scrollToCard(item.id);
                    }}
                    className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-(--dash-tile)"
                  >
                    <Dot tone={STATUS_TONE[item.status]} className="mt-1.5" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-(--dash-text)">{item.name}</span>
                      <span className="block text-xs text-(--dash-muted) break-words">
                        {item.message || t(`dashboard.status.${item.status}`)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverPanel>
      )}
    </Popover>
  );
}

function Counter({ value, label, tone }) {
  const colour = {
    ok: "text-(--dash-ok) border-(--dash-ok)",
    warn: "text-(--dash-warn) border-(--dash-warn)",
    bad: "text-(--dash-bad) border-(--dash-bad)",
  }[tone];
  return (
    <div className={classNames("dash-counter border-l-2 pl-4 sm:pl-5", colour)}>
      <div className="text-4xl font-light leading-none sm:text-6xl">{value}</div>
      <div className="mt-2 text-sm text-(--dash-text) whitespace-nowrap">{label}</div>
    </div>
  );
}

export default function DashboardHeader({ title, options = {}, language, showThemeToggle = true }) {
  const { t } = useTranslation();
  const now = useNow();
  const statuses = useDashboardStatuses();
  const summary = useMemo(() => summariseStatuses(statuses), [statuses]);
  const updatedAt = useLastUpdated();

  const locale = language || undefined;
  const hour12 = options.hour12;
  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", second: "2-digit", hour12 }),
    [locale, hour12],
  );
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" }),
    [locale],
  );

  const showCounters = options.counters !== false;

  return (
    <header className="dash-header flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <div className="order-2 lg:order-1">
        <h1 className="text-4xl font-semibold tracking-tight text-(--dash-text) sm:text-5xl">{title}</h1>
        <div className="mt-2 text-sm text-(--dash-muted) min-h-5">{now ? dateFormat.format(now) : ""}</div>
      </div>

      <div className="order-1 flex flex-col gap-6 lg:order-2 lg:items-end">
        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          {showThemeToggle && <ThemeButton />}
          {showCounters && <AttentionPill summary={summary} />}
          <div className="ml-auto text-right lg:ml-2">
            <div className="text-3xl font-normal leading-none text-(--dash-text) min-h-8">
              {now ? timeFormat.format(now) : ""}
            </div>
            {updatedAt && (
              <div className="mt-1 flex items-center justify-end gap-1.5 text-xs text-(--dash-muted)">
                <Dot tone="ok" />
                {t("dashboard.updated", { time: timeFormat.format(updatedAt) })}
              </div>
            )}
          </div>
        </div>
        {showCounters && (
          <div className="flex gap-6 sm:gap-10">
            <Counter value={summary.online} label={t("dashboard.servicesOnline")} tone={STATUS_TONE[STATUS.ONLINE]} />
            <Counter
              value={summary.attention}
              label={t("dashboard.needsAttention")}
              tone={STATUS_TONE[STATUS.ATTENTION]}
            />
            <Counter value={summary.offline} label={t("dashboard.offline")} tone={STATUS_TONE[STATUS.OFFLINE]} />
          </div>
        )}
      </div>
    </header>
  );
}
