// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import SonarrCard, { healthProblems } from "./sonarr";

const service = { name: "Sonarr" };
const widget = { type: "sonarr", service_name: "Sonarr", service_group: "Media", index: 0 };

function renderCard() {
  return renderWithProviders(
    <SonarrCard service={service} widget={widget} id="dash-media-sonarr" health={{ status: "unknown" }} />,
    { settings: {} },
  );
}

function mockEndpoints(overrides = {}) {
  const responses = {
    "wanted/missing": { data: { totalRecords: 4 } },
    queue: { data: { totalRecords: 2 } },
    series: { data: [{ id: 1 }, { id: 2 }, { id: 3 }] },
    health: { data: [] },
    ...overrides,
  };
  useWidgetAPI.mockImplementation((_widget, endpoint) => responses[endpoint] ?? { data: undefined });
}

const statValue = (label) => screen.getByText(label).previousSibling.textContent;

describe("dashboard/cards/sonarr", () => {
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

  it("uses the same endpoints as the classic widget plus health", () => {
    mockEndpoints();
    renderCard();

    const endpoints = useWidgetAPI.mock.calls.map(([, endpoint]) => endpoint);
    expect(endpoints).toEqual(expect.arrayContaining(["wanted/missing", "queue", "series", "health"]));
    expect(useWidgetAPI.mock.calls[0][0]).toBe(widget);
  });

  it("renders counts and an ok note when healthy", () => {
    mockEndpoints();
    renderCard();

    expect(statValue("sonarr.series")).toBe("3");
    expect(statValue("sonarr.wanted")).toBe("4");
    expect(statValue("sonarr.queued")).toBe("2");
    expect(screen.getByText("dashboard.cards.sonarr.healthy")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("shows health warnings, capped at two, and flags attention", () => {
    mockEndpoints({
      health: {
        data: [
          { source: "A", type: "warning", message: "Indexer search unavailable" },
          { source: "B", type: "notice", message: "Just a notice" },
          { source: "C", type: "error", message: "Download client unreachable" },
          { source: "D", type: "warning", message: "Root folder missing" },
        ],
      },
    });
    const { container } = renderCard();

    const notes = [...container.querySelectorAll(".dash-note")].map((el) => el.textContent);
    expect(notes).toEqual(["Download client unreachable", "Indexer search unavailable"]);
    expect(container.querySelector(".dash-note").className).toContain("border-l-(--dash-bad)");
    expect(screen.getByText("dashboard.cards.sonarr.more")).toBeInTheDocument();
    expect(screen.queryByText("Just a notice")).toBeNull();
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("shows an error note and offline status when a request fails", () => {
    mockEndpoints({ queue: { data: undefined, error: { message: "Unauthorized" } } });
    renderCard();

    expect(screen.getByText("dashboard.unreachable · Unauthorized")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
    expect(screen.queryByText("sonarr.series")).toBeNull();
  });

  it("ignores health payloads that are not arrays", () => {
    expect(healthProblems({ error: "nope" })).toEqual([]);
    expect(healthProblems(undefined)).toEqual([]);
  });
});
