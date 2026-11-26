// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import RadarrCard from "./radarr";

const service = { name: "Radarr" };
const widget = { type: "radarr", service_name: "Radarr", service_group: "Media", index: 0 };

function renderCard() {
  return renderWithProviders(
    <RadarrCard service={service} widget={widget} id="dash-media-radarr" health={{ status: "unknown" }} />,
    { settings: {} },
  );
}

function mockEndpoints(overrides = {}) {
  const responses = {
    movie: {
      data: {
        wanted: 3,
        have: 120,
        missing: 5,
        all: [
          { id: 7, title: "Dune" },
          { id: 8, title: "Arrival" },
        ],
      },
    },
    "queue/status": { data: { totalCount: 1 } },
    "queue/issues": { data: [] },
    health: { data: [] },
    ...overrides,
  };
  useWidgetAPI.mockImplementation((_widget, endpoint) => responses[endpoint] ?? { data: undefined });
}

const statValue = (label) => screen.getByText(label).previousSibling.textContent;

describe("dashboard/cards/radarr", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows skeleton tiles while loading", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });
    const { container } = renderCard();

    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(3);
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
    expect(container.querySelector(".dash-note")).toBeNull();
  });

  it("renders counts and an ok note when healthy", () => {
    mockEndpoints();
    renderCard();

    expect(statValue("radarr.movies")).toBe("120");
    expect(statValue("radarr.wanted")).toBe("3");
    expect(statValue("radarr.queued")).toBe("1");
    expect(screen.getByText("dashboard.cards.radarr.healthy")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("lists health issues before import problems and flags attention", () => {
    mockEndpoints({
      health: { data: [{ source: "Indexer", type: "warning", message: "No indexers available" }] },
      "queue/issues": {
        data: [
          {
            id: 1,
            movieId: 7,
            title: "Dune.2021.2160p",
            trackedDownloadStatus: "warning",
            message: "No files found are eligible for import",
          },
          { id: 2, movieId: 99, title: "Unknown.Release", trackedDownloadStatus: "error", message: "Sample" },
        ],
      },
    });
    const { container } = renderCard();

    const notes = [...container.querySelectorAll(".dash-note")].map((el) => el.textContent);
    expect(notes).toEqual(["No indexers available", "Dune: No files found are eligible for import"]);
    expect(screen.getByText("dashboard.cards.radarr.more")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("shows an error note and offline status when a request fails", () => {
    mockEndpoints({ health: { data: undefined, error: { message: "Bad gateway" } } });
    renderCard();

    expect(screen.getByText("dashboard.unreachable · Bad gateway")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
