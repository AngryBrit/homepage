// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import SteamCard from "./steam";

const service = { name: "Steam", description: "Games" };
const widget = { type: "steam", service_name: "Steam", service_group: "Fun", index: 0 };

function mockEndpoints(responses) {
  useWidgetAPI.mockImplementation((_widget, endpoint) => responses[endpoint] ?? { data: undefined });
}

function renderCard() {
  return renderWithProviders(
    <SteamCard service={service} widget={widget} id="dash-fun-steam" health={{ status: "unknown" }} />,
    { settings: {} },
  );
}

const games = [
  { appid: 1, name: "Factorio", playtime_2weeks: 125 },
  { appid: 2, name: "Balatro", playtime_2weeks: 45 },
  { appid: 3, name: "Old game" },
  { appid: 4, name: "Hades", playtime_2weeks: 300 },
  { appid: 5, name: "Celeste", playtime_2weeks: 10 },
  { appid: 6, name: "Tetris", playtime_2weeks: 5 },
];

describe("dashboard/cards/steam", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows a skeleton and the service description while loading", () => {
    mockEndpoints({});
    const { container } = renderCard();

    expect(screen.getByText("Games")).toBeInTheDocument();
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    expect(screen.queryByText("dashboard.cards.steam.lastTwoWeeks")).toBeNull();
  });

  it("shows the player state and top four games by recent playtime", () => {
    mockEndpoints({
      summary: { data: { response: { players: [{ personastate: 1, gameextrainfo: "Hades" }] } } },
      recent: { data: { response: { games } } },
    });
    const { container } = renderCard();

    expect(screen.getByText("steam.online", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.steam.playingGame", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.steam.lastTwoWeeks")).toBeInTheDocument();
    const labels = [...container.querySelectorAll(".dash-progress")].map(
      (el) => el.querySelector(".truncate").textContent,
    );
    expect(labels).toEqual(["Hades", "Factorio", "Balatro", "Celeste"]);
    expect(screen.getAllByText("dashboard.cards.steam.hoursMinutes")).toHaveLength(2);
    expect(screen.getAllByText("dashboard.cards.steam.minutes")).toHaveLength(2);
    // the top game fills the bar
    expect(container.querySelector(".dash-progress [style]").style.width).toBe("100%");
  });

  it("shows an empty state and not-in-game when nothing was played", () => {
    mockEndpoints({
      summary: { data: { response: { players: [{ personastate: 0 }] } } },
      recent: { data: { response: { total_count: 0 } } },
    });
    renderCard();

    expect(screen.getByText("steam.offline", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.steam.notInGame", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.steam.noGames")).toBeInTheDocument();
  });

  it("shows an error note when an endpoint fails", () => {
    mockEndpoints({
      summary: { data: undefined, error: { message: "Forbidden" } },
      recent: { data: undefined },
    });
    const { container } = renderCard();

    expect(screen.getByText("dashboard.unreachable · Forbidden")).toBeInTheDocument();
    expect(container.querySelector(".animate-pulse")).toBeNull();
    expect(container.querySelector(".dash-card-header .bg-\\(--dash-bad\\)")).not.toBeNull();
  });

  it("treats a missing player as an error status but still shows games", () => {
    mockEndpoints({
      summary: { data: { response: { players: [] } } },
      recent: { data: { response: { games } } },
    });
    const { container } = renderCard();

    expect(screen.getByText("Games")).toBeInTheDocument();
    expect(container.querySelector(".dash-card-header .bg-\\(--dash-bad\\)")).not.toBeNull();
    expect(screen.getByText("Hades")).toBeInTheDocument();
  });
});
