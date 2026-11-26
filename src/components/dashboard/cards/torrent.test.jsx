// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import TorrentCard from "./torrent";

const health = { status: "unknown" };

function renderCard(widget) {
  const service = { name: "Torrents", widgets: [widget] };
  return renderWithProviders(
    <TorrentCard service={service} widget={widget} id="dash-media-torrents" health={health} />,
  );
}

function statValues(container) {
  return [...container.querySelectorAll(".dash-stat")].map((el) => el.firstChild.textContent);
}

describe("components/dashboard/cards/torrent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows skeletons while loading", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });

    const widget = { type: "qbittorrent", index: 0 };
    const { container } = renderCard(widget);

    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "torrents");
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(4);
    expect(screen.getByText("qbittorrent.download")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
  });

  it("renders qbittorrent rates, counts and the top two downloads", () => {
    useWidgetAPI.mockReturnValue({
      data: [
        { name: "Alpha", state: "downloading", progress: 0.64, dlspeed: 100, upspeed: 5 },
        { name: "Beta", state: "forcedDL", progress: 0.2, dlspeed: 50, upspeed: 0 },
        { name: "Gamma", state: "downloading", progress: 0.1, dlspeed: 0, upspeed: 0 },
        { name: "Done", state: "uploading", progress: 1, dlspeed: 0, upspeed: 10 },
        { name: "Paused", state: "pausedUP", progress: 1, dlspeed: 0, upspeed: 0 },
      ],
      error: undefined,
    });

    const { container } = renderCard({ type: "qbittorrent", index: 0 });

    expect(statValues(container)).toEqual(["150", "15", "3", "1"]);
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("64")).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    expect(screen.queryByText("Gamma")).not.toBeInTheDocument();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
    expect(container.querySelectorAll(".dash-note")).toHaveLength(0);
  });

  it("flags errored and stalled qbittorrent torrents for attention", () => {
    useWidgetAPI.mockReturnValue({
      data: [
        { name: "Broken", state: "error", progress: 0.5, dlspeed: 0, upspeed: 0 },
        { name: "Stuck", state: "stalledDL", progress: 0.3, dlspeed: 0, upspeed: 0 },
      ],
      error: undefined,
    });

    renderCard({ type: "qbittorrent", index: 0 });

    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.torrent.errored · dashboard.cards.torrent.stalled")).toBeInTheDocument();
  });

  it("renders deluge data with the classic no-endpoint request", () => {
    useWidgetAPI.mockReturnValue({
      data: {
        torrents: {
          a: {
            name: "Linux ISO",
            state: "Downloading",
            progress: 42.5,
            download_payload_rate: 300,
            upload_payload_rate: 1,
          },
          b: { name: "Seeded", state: "Seeding", progress: 100, download_payload_rate: 0, upload_payload_rate: 2 },
          c: { name: "Bad", state: "Error", progress: 10, download_payload_rate: 0, upload_payload_rate: 0 },
        },
      },
      error: undefined,
    });

    const widget = { type: "deluge", index: 0 };
    const { container } = renderCard(widget);

    expect(useWidgetAPI).toHaveBeenCalledWith(widget, undefined);
    expect(screen.getByText("deluge.download")).toBeInTheDocument();
    expect(statValues(container)).toEqual(["300", "3", "1", "1"]);
    expect(screen.getByText("Linux ISO")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("renders the error note on error", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: { message: "nope" } });

    renderCard({ type: "deluge", index: 0 });

    expect(screen.getByText(/dashboard\.unreachable/)).toHaveTextContent("dashboard.unreachable · nope");
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
