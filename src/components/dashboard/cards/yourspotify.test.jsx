// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));

vi.mock("utils/proxy/use-widget-api", () => ({
  default: useWidgetAPI,
}));

import { DashboardStatusProvider, useDashboardStatuses } from "../status-context";

import YourSpotifyCard from "./yourspotify";

const health = { configured: false, status: "unknown", message: "" };
const service = { name: "Your Spotify" };
const widget = {
  type: "yourspotify",
  interval: "month",
  service_name: "Your Spotify",
  service_group: "Media",
  index: 0,
};

const recent = [
  {
    id: "1",
    name: "Track One",
    artist: "Artist A",
    image: "https://i.scdn.co/a.jpg",
    playedAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
  },
  { id: "2", name: "Track Two", artist: "Artist B", image: null, playedAt: null },
];

function mockApi(overrides = {}) {
  const responses = { songs: 1234, time: 3 * 3_600_000 + 1_800_000, artists: 210, recent, ...overrides };
  useWidgetAPI.mockImplementation((w, endpoint) => {
    const value = responses[endpoint];
    if (value instanceof Error) return { data: undefined, error: value };
    return { data: value, error: undefined };
  });
}

function stat(container, label) {
  const tile = [...container.querySelectorAll(".dash-stat")].find((el) => el.textContent.endsWith(label));
  return tile?.firstChild;
}

function renderCard(props = {}) {
  return renderWithProviders(<YourSpotifyCard service={service} widget={widget} id="y" health={health} {...props} />);
}

describe("dashboard/cards/yourspotify", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders skeletons while loading and uses the classic params", () => {
    useWidgetAPI.mockImplementation(() => ({ data: undefined, error: undefined }));
    const { container } = renderCard();
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(3);
    expect(container.querySelectorAll(".animate-pulse.h-9")).toHaveLength(3);
    expect(useWidgetAPI).toHaveBeenCalledWith(
      widget,
      "songs",
      expect.objectContaining({ timeSplit: "all", start: expect.any(String) }),
    );
  });

  it("renders stats, range label and recent tracks", () => {
    mockApi();
    const { container } = renderCard();
    expect(stat(container, "yourspotify.songs")).toHaveTextContent("1234");
    expect(stat(container, "dashboard.cards.yourspotify.listened")).toHaveTextContent("3.5");
    expect(stat(container, "yourspotify.artists")).toHaveTextContent("210");
    expect(screen.getByText("dashboard.cards.yourspotify.range.month")).toBeInTheDocument();
    expect(screen.queryByText("dashboard.status.online")).toBeNull();

    const rows = container.querySelectorAll(".dash-track");
    expect(rows).toHaveLength(2);
    expect(screen.getByText("Track One")).toBeInTheDocument();
    expect(screen.getByText("Artist A")).toBeInTheDocument();
    expect(rows[0].querySelector("img")).toHaveAttribute("src", "https://i.scdn.co/a.jpg");
    expect(rows[0].textContent).toMatch(/5 min\.? ago/);
    expect(rows[1].querySelector("img")).toBeNull();
  });

  it("reports attention from health and hides the list if history fails", () => {
    mockApi({ recent: new Error("not found") });
    let reported;
    function Probe() {
      reported = useDashboardStatuses();
      return null;
    }
    const { container } = renderWithProviders(
      <DashboardStatusProvider>
        <YourSpotifyCard
          service={service}
          widget={widget}
          id="y"
          health={{ configured: true, status: "attention", message: "Slow" }}
        />
        <Probe />
      </DashboardStatusProvider>,
    );
    expect(container.querySelectorAll(".dash-track")).toHaveLength(0);
    expect(stat(container, "yourspotify.songs")).toHaveTextContent("1234");
    // the range label replaces the badge, but the status still reaches the header counters
    expect(screen.getByText("dashboard.cards.yourspotify.range.month")).toBeInTheDocument();
    expect(reported.y).toEqual({ name: "Your Spotify", status: "attention", message: "Slow" });
  });

  it("shows an error note and the status badge on API error", () => {
    mockApi({ songs: new Error("boom") });
    renderCard();
    expect(screen.getByText("dashboard.unreachable · boom")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
