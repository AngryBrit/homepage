// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));

vi.mock("utils/proxy/use-widget-api", () => ({
  default: useWidgetAPI,
}));

import HomeAssistantCard from "./homeassistant";

const unknownHealth = { configured: false, status: "unknown", message: "", latency: undefined, uptime: null };
const widget = { type: "homeassistant", service_name: "Home Assistant", service_group: "Home", index: 0 };

function stat(container, label) {
  const tile = [...container.querySelectorAll(".dash-stat")].find((el) => el.textContent.endsWith(label));
  return tile?.firstChild;
}

function renderCard({ service = { name: "Home Assistant" }, health = unknownHealth } = {}) {
  return renderWithProviders(<HomeAssistantCard service={service} widget={widget} id="h" health={health} />);
}

describe("dashboard/cards/homeassistant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders skeletons while loading and uses the classic refresh interval", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });
    const { container } = renderCard();
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(3);
    expect(useWidgetAPI).toHaveBeenCalledWith(widget, null, { refreshInterval: 60000 });
  });

  it("renders widget query results as tiles", () => {
    useWidgetAPI.mockReturnValue({
      data: [
        { label: "homeassistant.people_home", value: "2 / 3" },
        { label: "homeassistant.lights_on", value: "4 / 12" },
        { label: "Living room", value: "21.5 °C" },
      ],
      error: undefined,
    });
    const { container } = renderCard();
    expect(stat(container, "homeassistant.people_home")).toHaveTextContent("2 / 3");
    expect(stat(container, "homeassistant.lights_on")).toHaveTextContent("4 / 12");
    expect(stat(container, "Living room")).toHaveTextContent("21.5 °C");
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("adds HTTP check tiles when siteMonitor is configured", () => {
    useWidgetAPI.mockReturnValue({ data: [], error: undefined });
    const { container } = renderCard({
      service: { name: "Home Assistant", siteMonitor: "http://ha.local:8123" },
      health: { configured: true, status: "online", message: "", latency: 41.6, httpStatus: 200, uptime: 100 },
    });
    expect(stat(container, "dashboard.health.latency")).toHaveTextContent("42");
    expect(stat(container, "dashboard.health.status")).toHaveTextContent("200");
    expect(stat(container, "dashboard.health.uptime")).toHaveTextContent("100");
    expect(screen.getByText("dashboard.cards.homeassistant.httpCheck")).toBeInTheDocument();
  });

  it("reports attention when the site monitor does", () => {
    useWidgetAPI.mockReturnValue({ data: [{ label: "homeassistant.people_home", value: "1 / 2" }], error: undefined });
    renderCard({
      service: { name: "Home Assistant", description: "Smart home", siteMonitor: "http://ha.local:8123" },
      health: { configured: true, status: "attention", message: "Slow", latency: 900, httpStatus: 200, uptime: 50 },
    });
    expect(screen.getByText("Smart home")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("shows an error note but keeps HTTP check tiles on API error", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: { message: "HTTP Error" } });
    const { container } = renderCard({
      service: { name: "Home Assistant", siteMonitor: "http://ha.local:8123" },
      health: { configured: true, status: "offline", message: "HTTP check failed", uptime: 0 },
    });
    expect(screen.getByText("dashboard.unreachable · HTTP Error")).toBeInTheDocument();
    expect(stat(container, "dashboard.health.status")).toHaveTextContent("-");
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
