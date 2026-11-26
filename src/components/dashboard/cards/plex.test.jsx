// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import PlexCard, { plexSessionLine } from "./plex";

const widget = { type: "plex", service_name: "Plex", service_group: "Media", index: 0 };
const service = { name: "Plex", widgets: [widget] };
const health = { status: "unknown" };

function renderCard() {
  return renderWithProviders(<PlexCard service={service} widget={widget} id="dash-media-plex" health={health} />);
}

function statValues(container) {
  return [...container.querySelectorAll(".dash-stat")].map((el) => el.firstChild.textContent);
}

describe("components/dashboard/cards/plex", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the classic unified endpoint and shows skeletons while loading", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });

    const { container } = renderCard();

    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "unified", { refreshInterval: 5000 });
    expect(screen.getByText("plex.streams")).toBeInTheDocument();
    expect(screen.getByText("plex.movies")).toBeInTheDocument();
    expect(screen.getByText("plex.tv")).toBeInTheDocument();
    expect(screen.getByText("plex.albums")).toBeInTheDocument();
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(4);
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
  });

  it("renders counts and up to three now-playing notes", () => {
    useWidgetAPI.mockReturnValue({
      data: {
        streams: "4",
        movies: 120,
        tv: 30,
        albums: 7,
        sessions: [
          { type: "episode", title: "Pilot", grandparentTitle: "The Show", user: "alice" },
          { type: "movie", title: "A Film", user: "bob" },
          { type: "track", title: "Song", grandparentTitle: "Artist" },
          { type: "movie", title: "Fourth", user: "carol" },
        ],
      },
      error: undefined,
    });

    const { container } = renderCard();

    expect(statValues(container)).toEqual(["4", "120", "30", "7"]);
    expect(screen.getByText("The Show · Pilot · alice")).toBeInTheDocument();
    expect(screen.getByText("A Film · bob")).toBeInTheDocument();
    expect(screen.getByText("Song · Artist")).toBeInTheDocument();
    expect(screen.queryByText(/Fourth/)).not.toBeInTheDocument();
    expect(container.querySelectorAll(".dash-note")).toHaveLength(3);
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("renders no notes when nothing is playing", () => {
    useWidgetAPI.mockReturnValue({ data: { streams: "0", movies: 1, tv: 2, albums: 3 }, error: undefined });

    const { container } = renderCard();

    expect(statValues(container)).toEqual(["0", "1", "2", "3"]);
    expect(container.querySelectorAll(".dash-note")).toHaveLength(0);
  });

  it("renders the error note and offline status on error", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: { message: "nope" } });

    renderCard();

    expect(screen.getByText(/dashboard\.unreachable/)).toHaveTextContent("dashboard.unreachable · nope");
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
    expect(screen.queryByText("plex.movies")).not.toBeInTheDocument();
  });

  it("builds session lines by media type", () => {
    expect(plexSessionLine({ type: "episode", title: "Ep", grandparentTitle: "Show" })).toBe("Show · Ep");
    expect(plexSessionLine({ type: "movie", title: "Film", user: "u" })).toBe("Film · u");
  });
});
