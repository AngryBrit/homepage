// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  DashboardStatusProvider,
  STATUS,
  deriveStatus,
  errorMessage,
  summariseStatuses,
  useCardStatus,
  useDashboardStatuses,
  useReportStatus,
} from "./status-context";

describe("dashboard/status-context summariseStatuses", () => {
  it("counts statuses and lists problems, offline first then by name", () => {
    const summary = summariseStatuses({
      a: { name: "Zeta", status: "attention", message: "slow" },
      b: { name: "Beta", status: "offline", message: "down" },
      c: { name: "Alpha", status: "attention", message: "" },
      d: { name: "Gamma", status: "online", message: "" },
      e: { name: "Delta", status: "offline", message: "" },
      f: { name: "Epsilon", status: "unknown", message: "" },
    });

    expect(summary).toMatchObject({ online: 1, attention: 2, offline: 2 });
    expect(summary.items.map((i) => i.id)).toEqual(["b", "e", "c", "a"]);
    expect(summary.items[0]).toEqual({ id: "b", name: "Beta", status: "offline", message: "down" });
  });

  it("returns zeros for no statuses", () => {
    expect(summariseStatuses({})).toEqual({ online: 0, attention: 0, offline: 0, items: [] });
  });
});

describe("dashboard/status-context errorMessage", () => {
  it("handles every error shape", () => {
    expect(errorMessage(null)).toBe("");
    expect(errorMessage("plain")).toBe("plain");
    expect(errorMessage({ message: "flat" })).toBe("flat");
    expect(errorMessage({ message: { message: "nested" } })).toBe("nested");
    expect(errorMessage({ code: 500 })).toBe("Error");
  });
});

describe("dashboard/status-context deriveStatus", () => {
  it("maps error, missing data, warnings and data", () => {
    expect(deriveStatus({ error: { message: "nope" }, data: {} })).toEqual({ status: "offline", message: "nope" });
    expect(deriveStatus({ data: undefined })).toEqual({ status: "unknown", message: "" });
    expect(deriveStatus({ data: {}, warnings: [false, "Disk hot", null, "Fan"] })).toEqual({
      status: "attention",
      message: "Disk hot · Fan",
    });
    expect(deriveStatus({ data: {}, warnings: [false, undefined] })).toEqual({ status: "online", message: "" });
  });

  it("lets an offline health check override anything but an error", () => {
    const health = { status: STATUS.OFFLINE, message: "Ping failed" };
    expect(deriveStatus({ data: {}, health })).toEqual({ status: "offline", message: "Ping failed" });
    expect(deriveStatus({ data: {}, warnings: ["w"], health })).toEqual({ status: "offline", message: "Ping failed" });
    expect(deriveStatus({ error: "api down", health })).toEqual({ status: "offline", message: "api down" });
  });

  it("merges attention from health with existing warnings", () => {
    const health = { status: STATUS.ATTENTION, message: "Container unhealthy" };
    expect(deriveStatus({ data: {}, health })).toEqual({ status: "attention", message: "Container unhealthy" });
    expect(deriveStatus({ data: {}, warnings: ["Disk hot"], health })).toEqual({
      status: "attention",
      message: "Disk hot · Container unhealthy",
    });
    expect(deriveStatus({ error: "x", health }).status).toBe("offline");
  });

  it("uses an online health check only when the card itself can't tell", () => {
    const health = { status: STATUS.ONLINE, message: "" };
    expect(deriveStatus({ data: null, health })).toEqual({ status: "online", message: "" });
    expect(deriveStatus({ data: {}, warnings: ["w"], health }).status).toBe("attention");
  });
});

function Reporter({ id, name, status, message }) {
  useReportStatus(id, name, status, message);
  return null;
}

function CardStatus({ id, input }) {
  const derived = useCardStatus(id, "Card", input);
  return <div data-testid={`derived-${id}`}>{derived.status}</div>;
}

function Dump() {
  const statuses = useDashboardStatuses();
  return <pre data-testid="statuses">{JSON.stringify(statuses)}</pre>;
}

const statuses = () => JSON.parse(screen.getByTestId("statuses").textContent);

describe("dashboard/status-context useReportStatus", () => {
  it("reports, updates and clears statuses through the provider", () => {
    const { rerender } = render(
      <DashboardStatusProvider>
        <Reporter id="a" name="Plex" status="online" />
        <Reporter id="b" name="Sonarr" status="offline" message="Unauthorized" />
        <Reporter id="c" name="Nothing" status="unknown" />
        <Reporter id={null} name="No id" status="online" />
        <Dump />
      </DashboardStatusProvider>,
    );

    expect(statuses()).toEqual({
      a: { name: "Plex", status: "online", message: "" },
      b: { name: "Sonarr", status: "offline", message: "Unauthorized" },
    });

    rerender(
      <DashboardStatusProvider>
        <Reporter id="a" name="Plex" status="unknown" />
        <Reporter id="b" name="Sonarr" status="attention" message="Slow" />
        <Reporter id="c" name="Nothing" status="unknown" />
        <Reporter id={null} name="No id" status="online" />
        <Dump />
      </DashboardStatusProvider>,
    );

    expect(statuses()).toEqual({ b: { name: "Sonarr", status: "attention", message: "Slow" } });
  });

  it("clears a status when the reporting component unmounts", () => {
    const tree = (show) => (
      <DashboardStatusProvider>
        {show && <Reporter id="a" name="Plex" status="offline" message="down" />}
        <Dump />
      </DashboardStatusProvider>
    );
    const { rerender } = render(tree(true));
    expect(Object.keys(statuses())).toEqual(["a"]);

    act(() => rerender(tree(false)));
    expect(statuses()).toEqual({});
  });

  it("derives and reports in one call with useCardStatus", () => {
    render(
      <DashboardStatusProvider>
        <CardStatus id="x" input={{ data: {}, warnings: ["Low disk"] }} />
        <Dump />
      </DashboardStatusProvider>,
    );

    expect(screen.getByTestId("derived-x").textContent).toBe("attention");
    expect(statuses()).toEqual({ x: { name: "Card", status: "attention", message: "Low disk" } });
  });

  it("is a no-op without a provider", () => {
    render(<Reporter id="a" name="Plex" status="online" />);
    render(<Dump />);
    expect(statuses()).toEqual({});
  });
});
