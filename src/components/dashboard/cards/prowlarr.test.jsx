// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import ProwlarrCard from "./prowlarr";

const service = { name: "Prowlarr" };
const widget = { type: "prowlarr", service_name: "Prowlarr", service_group: "Media", index: 0 };

function renderCard() {
  return renderWithProviders(
    <ProwlarrCard service={service} widget={widget} id="dash-media-prowlarr" health={{ status: "unknown" }} />,
    { settings: {} },
  );
}

function mockEndpoints(overrides = {}) {
  const responses = {
    indexer: {
      data: [
        { id: 1, name: "Alpha", enable: true },
        { id: 2, name: "Bravo", enable: true },
        { id: 3, name: "Charlie", enable: false },
      ],
    },
    indexerstatus: { data: [] },
    ...overrides,
  };
  useWidgetAPI.mockImplementation((_widget, endpoint) => responses[endpoint] ?? { data: undefined });
}

const statValue = (label) => screen.getByText(label).previousSibling.textContent;

describe("dashboard/cards/prowlarr", () => {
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

  it("renders indexer counts and an ok note when none are failing", () => {
    mockEndpoints();
    renderCard();

    expect(statValue("prowlarr.enableIndexers")).toBe("3");
    expect(statValue("dashboard.cards.prowlarr.enabled")).toBe("2");
    expect(statValue("dashboard.cards.prowlarr.failing")).toBe("0");
    expect(screen.getByText("dashboard.cards.prowlarr.allHealthy")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("warns about failing indexers", () => {
    mockEndpoints({
      indexerstatus: {
        data: [
          { indexerId: 2, disabledTill: "2099-01-01T00:00:00Z" },
          { indexerId: 42, disabledTill: "2099-01-01T00:00:00Z" },
        ],
      },
    });
    const { container } = renderCard();

    expect(statValue("dashboard.cards.prowlarr.failing")).toBe("2");
    const note = container.querySelector(".dash-note");
    expect(note.textContent).toBe("dashboard.cards.prowlarr.failingIndexers");
    expect(note.getAttribute("title")).toBe("Bravo, #42");
    expect(note.className).toContain("border-l-(--dash-warn)");
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("shows an error note and offline status when a request fails", () => {
    mockEndpoints({ indexerstatus: { data: undefined, error: { message: "Timeout" } } });
    renderCard();

    expect(screen.getByText("dashboard.unreachable · Timeout")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
