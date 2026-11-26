import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// online: working normally; attention: working but something needs a look;
// offline: unreachable or erroring; unknown: no way to tell (not counted)
export const STATUS = {
  ONLINE: "online",
  ATTENTION: "attention",
  OFFLINE: "offline",
  UNKNOWN: "unknown",
};

const DashboardStatusContext = createContext({ statuses: {}, report: () => {}, clear: () => {} });

export function DashboardStatusProvider({ children }) {
  const [statuses, setStatuses] = useState({});

  const report = useCallback((id, entry) => {
    setStatuses((current) => {
      const previous = current[id];
      if (
        previous &&
        previous.status === entry.status &&
        previous.message === entry.message &&
        previous.name === entry.name
      ) {
        return current;
      }
      return { ...current, [id]: entry };
    });
  }, []);

  const clear = useCallback((id) => {
    setStatuses((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  }, []);

  const value = useMemo(() => ({ statuses, report, clear }), [statuses, report, clear]);

  return <DashboardStatusContext.Provider value={value}>{children}</DashboardStatusContext.Provider>;
}

export function useDashboardStatuses() {
  return useContext(DashboardStatusContext).statuses;
}

export function summariseStatuses(statuses) {
  const summary = { online: 0, attention: 0, offline: 0, items: [] };
  Object.entries(statuses).forEach(([id, entry]) => {
    if (entry.status === STATUS.ONLINE) summary.online += 1;
    if (entry.status === STATUS.ATTENTION) summary.attention += 1;
    if (entry.status === STATUS.OFFLINE) summary.offline += 1;
    if (entry.status === STATUS.ATTENTION || entry.status === STATUS.OFFLINE) {
      summary.items.push({ id, ...entry });
    }
  });
  summary.items.sort((a, b) =>
    a.status === b.status ? a.name.localeCompare(b.name) : a.status === "offline" ? -1 : 1,
  );
  return summary;
}

// Cards call this every render with their current state; only changes are stored.
export function useReportStatus(id, name, status, message) {
  const { report, clear } = useContext(DashboardStatusContext);

  useEffect(() => {
    if (!id) return;
    if (!status || status === STATUS.UNKNOWN) {
      clear(id);
    } else {
      report(id, { name, status, message: message ?? "" });
    }
  }, [id, name, status, message, report, clear]);

  useEffect(() => () => id && clear(id), [id, clear]);
}

// Shared rule for API-backed cards: an error means offline, warnings mean attention.
// `health` (from useServiceHealth) can only make things worse, never better.
export function deriveStatus({ error, data, warnings = [], health }) {
  let result;
  const active = warnings.filter(Boolean);
  if (error) result = { status: STATUS.OFFLINE, message: errorMessage(error) };
  else if (!data) result = { status: STATUS.UNKNOWN, message: "" };
  else if (active.length) result = { status: STATUS.ATTENTION, message: active.join(" · ") };
  else result = { status: STATUS.ONLINE, message: "" };

  if (health?.status === STATUS.OFFLINE && result.status !== STATUS.OFFLINE) {
    return { status: STATUS.OFFLINE, message: health.message };
  }
  if (health?.status === STATUS.ATTENTION && result.status !== STATUS.OFFLINE) {
    return {
      status: STATUS.ATTENTION,
      message: [result.message, health.message].filter(Boolean).join(" · "),
    };
  }
  if (result.status === STATUS.UNKNOWN && health?.status === STATUS.ONLINE) return { ...health };
  return result;
}

export function errorMessage(error) {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (typeof error.message === "string") return error.message;
  if (typeof error.message?.message === "string") return error.message.message;
  return "Error";
}

// Derive + report in one call; returns the derived { status, message }.
export function useCardStatus(id, name, input) {
  const derived = deriveStatus(input);
  useReportStatus(id, name, derived.status, derived.message);
  return derived;
}
