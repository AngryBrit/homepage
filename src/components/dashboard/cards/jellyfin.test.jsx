// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import JellyfinCard, { sessionLine } from "./jellyfin";

const health = { status: "unknown" };
const counts = { MovieCount: 100, SeriesCount: 20, EpisodeCount: 500, SongCount: 9 };
const sessions = [
  { Id: "idle", UserName: "nobody" },
  {
    Id: "a",
    UserName: "alice",
    NowPlayingItem: { Type: "Episode", Name: "Pilot", SeriesName: "Show", ParentIndexNumber: 1, IndexNumber: 2 },
    PlayState: { PositionTicks: 0 },
  },
  { Id: "b", UserName: "bob", NowPlayingItem: { Type: "Movie", Name: "A Film" }, PlayState: { PositionTicks: 0 } },
];

function mockApi({ sessionsData, countData, sessionsError, countError }) {
  useWidgetAPI.mockImplementation((_widget, endpoint) => {
    if (endpoint.startsWith("Sessions")) return { data: sessionsData, error: sessionsError };
    if (endpoint.startsWith("Count")) return { data: countData, error: countError };
    return { data: undefined, error: undefined };
  });
}

function renderCard(widget) {
  const service = { name: "Jellyfin", widgets: [widget] };
  return renderWithProviders(
    <JellyfinCard service={service} widget={widget} id="dash-media-jellyfin" health={health} />,
  );
}

function statValues(container) {
  return [...container.querySelectorAll(".dash-stat")].map((el) => el.firstChild.textContent);
}

describe("components/dashboard/cards/jellyfin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows skeletons while loading and uses the classic endpoints", () => {
    mockApi({});

    const widget = { type: "jellyfin", index: 0 };
    const { container } = renderCard(widget);

    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "Sessions", { refreshInterval: 5000 });
    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "Count", { refreshInterval: 60000 });
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(4);
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
  });

  it("renders counts and now-playing notes for jellyfin v2", () => {
    mockApi({ sessionsData: sessions, countData: counts });

    const widget = { type: "jellyfin", version: 2, enableUser: true, index: 0 };
    const { container } = renderCard(widget);

    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "SessionsV2", { refreshInterval: 5000 });
    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "CountV2", { refreshInterval: 60000 });
    expect(statValues(container)).toEqual(["2", "100", "20", "500"]);
    expect(screen.getByText("jellyfin.movies")).toBeInTheDocument();
    expect(screen.getByText("Show · Pilot · alice")).toBeInTheDocument();
    expect(screen.getByText("A Film · bob")).toBeInTheDocument();
    expect(container.querySelectorAll(".dash-note")).toHaveLength(2);
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("uses emby labels and hides users unless enableUser is set", () => {
    mockApi({ sessionsData: sessions, countData: counts });

    renderCard({ type: "emby", index: 0 });

    expect(screen.getByText("emby.series")).toBeInTheDocument();
    expect(screen.getByText("A Film")).toBeInTheDocument();
    expect(screen.queryByText(/alice/)).not.toBeInTheDocument();
  });

  it("skips sessions when now playing is disabled", () => {
    mockApi({ countData: counts });

    const widget = { type: "jellyfin", enableNowPlaying: false, index: 0 };
    const { container } = renderCard(widget);

    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "", { refreshInterval: undefined });
    expect(statValues(container)).toEqual(["-", "100", "20", "500"]);
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("renders the error note on error", () => {
    mockApi({ countData: counts, sessionsError: { message: "boom" } });

    renderCard({ type: "jellyfin", index: 0 });

    expect(screen.getByText(/dashboard\.unreachable/)).toHaveTextContent("dashboard.unreachable · boom");
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });

  it("adds episode numbers when showEpisodeNumber is set", () => {
    expect(sessionLine(sessions[1], { enableUser: false, showEpisodeNumber: true })).toBe("Show · S01E02 · Pilot");
  });
});
