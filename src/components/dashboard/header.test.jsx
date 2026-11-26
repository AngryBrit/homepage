// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeContext } from "utils/contexts/theme";
import { describe, expect, it, vi } from "vitest";

import { markUpdated } from "./clock";
import DashboardHeader from "./header";
import { DashboardStatusProvider, useReportStatus } from "./status-context";

function Report({ id, name, status, message }) {
  useReportStatus(id, name, status, message);
  return null;
}

function renderHeader({ reports = [], theme = { theme: "dark", setTheme: vi.fn() }, ...props } = {}) {
  const result = render(
    <ThemeContext.Provider value={theme}>
      <DashboardStatusProvider>
        {reports.map((r) => (
          <Report key={r.id} {...r} />
        ))}
        <DashboardHeader title="My Lab" {...props} />
      </DashboardStatusProvider>
    </ThemeContext.Provider>,
  );
  return { ...result, theme };
}

const counters = (container) =>
  [...container.querySelectorAll(".dash-counter")].map((el) => [
    el.lastChild.textContent,
    Number(el.firstChild.textContent),
  ]);

describe("dashboard/header", () => {
  it("renders the title and an all-clear state", () => {
    const { container } = renderHeader({ reports: [{ id: "a", name: "Plex", status: "online" }] });

    expect(screen.getByRole("heading", { name: "My Lab" })).toBeInTheDocument();
    expect(screen.getByText("dashboard.allClear")).toBeInTheDocument();
    expect(counters(container)).toEqual([
      ["dashboard.servicesOnline", 1],
      ["dashboard.needsAttention", 0],
      ["dashboard.offline", 0],
    ]);
  });

  it("counts reported statuses and lists problems in the popover", () => {
    const { container } = renderHeader({
      reports: [
        { id: "a", name: "Plex", status: "online" },
        { id: "b", name: "Sonarr", status: "attention", message: "Indexer down" },
        { id: "c", name: "Radarr", status: "offline", message: "" },
        { id: "d", name: "Jellyfin", status: "online" },
        { id: "e", name: "Ghost", status: "unknown" },
      ],
    });

    expect(counters(container)).toEqual([
      ["dashboard.servicesOnline", 2],
      ["dashboard.needsAttention", 1],
      ["dashboard.offline", 1],
    ]);
    expect(screen.queryByText("dashboard.allClear")).toBeNull();

    const pill = screen.getByRole("button", { name: /dashboard\.needsAttention/ });
    expect(pill.textContent).toBe("dashboard.needsAttention2");

    fireEvent.click(pill);
    const items = screen.getAllByRole("button").filter((b) => b !== pill && b.title !== "dashboard.toggleTheme");
    expect(items.map((b) => b.textContent)).toEqual(["Radarrdashboard.status.offline", "SonarrIndexer down"]);
  });

  it("hides counters and the pill when counters are off", () => {
    const { container } = renderHeader({
      options: { counters: false },
      reports: [{ id: "b", name: "Sonarr", status: "offline" }],
    });

    expect(container.querySelectorAll(".dash-counter")).toHaveLength(0);
    expect(screen.queryByText("dashboard.needsAttention")).toBeNull();
  });

  it("toggles the theme", () => {
    const { theme } = renderHeader();

    fireEvent.click(screen.getByRole("button", { name: "dashboard.toggleTheme" }));

    expect(theme.setTheme).toHaveBeenCalledWith("light");
  });

  it("omits the theme button when disabled or no theme is set", () => {
    renderHeader({ showThemeToggle: false });
    expect(screen.queryByRole("button", { name: "dashboard.toggleTheme" })).toBeNull();
  });

  it("shows when data was last updated", () => {
    renderHeader();
    expect(screen.queryByText("dashboard.updated")).toBeNull();

    act(() => markUpdated());

    expect(screen.getByText("dashboard.updated")).toBeInTheDocument();
  });
});
