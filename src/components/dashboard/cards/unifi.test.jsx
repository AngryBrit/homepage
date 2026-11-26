// @vitest-environment jsdom

import { fireEvent, screen } from "@testing-library/react";
import { ThemeContext } from "utils/contexts/theme";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

// recharts needs layout measurements jsdom doesn't have; render simple stand-ins
vi.mock("recharts", () => {
  const Stub = (name) => {
    function RechartsStub({ children, data }) {
      return (
        <div data-testid={name} data-points={data ? data.length : undefined}>
          {children}
        </div>
      );
    }
    return RechartsStub;
  };
  return {
    ResponsiveContainer: Stub("ResponsiveContainer"),
    BarChart: Stub("BarChart"),
    AreaChart: Stub("AreaChart"),
    Bar: Stub("Bar"),
    Area: Stub("Area"),
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Tooltip: () => null,
  };
});

import UnifiCard from "./unifi";

const service = { name: "Gateway" };
const baseWidget = { type: "unifi", service_name: "Gateway", service_group: "Network", index: 0 };

const sites = (health) => ({
  data: [
    { name: "abc", desc: "Office", health: [] },
    { name: "default", desc: "Default", health },
  ],
});

const healthyHealth = [
  {
    subsystem: "wan",
    status: "ok",
    "rx_bytes-r": 1250000,
    "tx_bytes-r": 125000,
    "gw_system-stats": { uptime: 172800 },
  },
  { subsystem: "www", status: "ok" },
  { subsystem: "lan", status: "ok", num_user: 3 },
  { subsystem: "wlan", status: "ok", num_user: 5 },
];

const traffic = {
  range: "24h",
  interval: 3600,
  points: [
    { time: 1, down: 10, up: 1 },
    { time: 2, down: 20, up: 2 },
  ],
  peak: { down: 250.5, up: 20 },
  peakWindow: "5min",
};

const clients = {
  window: "24h",
  wired: 1,
  wireless: 2,
  clients: [
    { name: "laptop", bytes: 5000 },
    { name: "phone", bytes: 1000 },
  ],
};

function mockEndpoints(responses) {
  useWidgetAPI.mockImplementation((_widget, endpoint) => responses[endpoint] ?? { data: undefined });
}

function renderCard(widget = baseWidget) {
  return renderWithProviders(
    <ThemeContext.Provider value={{ theme: "dark", setTheme: () => {} }}>
      <UnifiCard service={service} widget={widget} id="dash-network-gateway" health={{ status: "unknown" }} />
    </ThemeContext.Provider>,
    { settings: {} },
  );
}

const tile = (label) => screen.getByText(label).nextSibling.textContent;

describe("dashboard/cards/unifi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requests sites, traffic and clients", () => {
    mockEndpoints({});
    renderCard();

    const calls = useWidgetAPI.mock.calls.map(([, endpoint, params]) => [endpoint, params]);
    expect(calls).toEqual(
      expect.arrayContaining([
        ["stat/sites", { refreshInterval: 30000 }],
        ["dashboard/traffic", { range: "24h", refreshInterval: 300000 }],
        ["dashboard/clients", { refreshInterval: 300000 }],
      ]),
    );
  });

  it("shows skeletons while loading", () => {
    mockEndpoints({});
    const { container } = renderCard();

    expect(screen.getByText("dashboard.cards.unifi.now")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThanOrEqual(5);
    expect(screen.queryByTestId("ResponsiveContainer")).toBeNull();
  });

  it("renders tiles, the chart and top clients", () => {
    mockEndpoints({
      "stat/sites": { data: sites(healthyHealth) },
      "dashboard/traffic": { data: traffic },
      "dashboard/clients": { data: clients },
    });
    renderCard();

    // 1,250,000 B/s -> 10 Mbps down, 125,000 B/s -> 1 Mbps up
    expect(tile("dashboard.cards.unifi.now")).toBe("↓ 10 ↑ 1Mbps");
    expect(tile("dashboard.cards.unifi.peak5min")).toBe("250.5Mbps");
    expect(tile("dashboard.cards.unifi.wan")).toBe("dashboard.cards.unifi.up · dashboard.cards.unifi.days");
    // lan/wlan num_user take precedence over the clients endpoint counts
    expect(tile("dashboard.cards.unifi.clients")).toBe("8dashboard.cards.unifi.clientSplit");

    expect(screen.getByTestId("BarChart").dataset.points).toBe("2");
    expect(screen.getByText("dashboard.cards.unifi.hourlyAverages")).toBeInTheDocument();

    expect(screen.getByText("dashboard.cards.unifi.topClients")).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.unifi.last24h")).toBeInTheDocument();
    expect(screen.getByText("laptop")).toBeInTheDocument();
    expect(screen.getByText("phone")).toBeInTheDocument();
    expect(screen.getByText("5000")).toBeInTheDocument();
    // online cards don't show a status badge in the aside
    expect(screen.queryByText("dashboard.status.online")).toBeNull();
  });

  it("switches range and chart type", () => {
    mockEndpoints({
      "stat/sites": { data: sites(healthyHealth) },
      "dashboard/traffic": { data: traffic },
      "dashboard/clients": { data: clients },
    });
    renderCard();

    fireEvent.click(screen.getByRole("button", { name: "dashboard.cards.unifi.days7" }));
    expect(useWidgetAPI).toHaveBeenLastCalledWith(baseWidget, "dashboard/clients", { refreshInterval: 300000 });
    expect(useWidgetAPI).toHaveBeenCalledWith(baseWidget, "dashboard/traffic", {
      range: "7d",
      refreshInterval: 300000,
    });
    expect(screen.getByText("dashboard.cards.unifi.dailyAverages")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("dashboard.cards.unifi.line"));
    expect(screen.getByTestId("AreaChart")).toBeInTheDocument();
    expect(screen.queryByTestId("BarChart")).toBeNull();
  });

  it("falls back to the clients endpoint counts and session window", () => {
    mockEndpoints({
      "stat/sites": {
        data: sites([{ subsystem: "www", status: "ok", "rx_bytes-r": 125000, "tx_bytes-r": 250000 }]),
      },
      "dashboard/traffic": { data: { ...traffic, peakWindow: "hourly" } },
      "dashboard/clients": { data: { ...clients, window: "session", clients: [] } },
    });
    renderCard();

    expect(tile("dashboard.cards.unifi.now")).toBe("↓ 1 ↑ 2Mbps");
    expect(tile("dashboard.cards.unifi.peakHourly")).toBe("250.5Mbps");
    expect(tile("dashboard.cards.unifi.clients")).toBe("3dashboard.cards.unifi.clientSplit");
    expect(tile("dashboard.cards.unifi.wan")).toBe("dashboard.cards.unifi.down");
    expect(screen.getByText("dashboard.cards.unifi.thisSession")).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.unifi.noClients")).toBeInTheDocument();
  });

  it("flags a WAN problem as attention", () => {
    mockEndpoints({
      "stat/sites": { data: sites([{ subsystem: "wan", status: "error" }]) },
      "dashboard/traffic": { data: traffic },
      "dashboard/clients": { data: clients },
    });
    renderCard();

    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
    expect(tile("dashboard.cards.unifi.now")).toBe("↓ - ↑ -Mbps");
  });

  it("shows unavailable messages when traffic and clients fail", () => {
    mockEndpoints({
      "stat/sites": { data: sites(healthyHealth) },
      "dashboard/traffic": { data: undefined, error: { message: "HTTP Error 400" } },
      "dashboard/clients": { data: undefined, error: { message: "HTTP Error 400" } },
    });
    renderCard();

    expect(screen.getByText("dashboard.cards.unifi.trafficUnavailable")).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.unifi.clientsUnavailable")).toBeInTheDocument();
    expect(tile("dashboard.cards.unifi.peak5min")).toBe("-");
    expect(screen.queryByTestId("ResponsiveContainer")).toBeNull();
  });

  it("shows an error when the sites request fails", () => {
    mockEndpoints({ "stat/sites": { data: undefined, error: { message: "HTTP Error 401" } } });
    renderCard();

    expect(screen.getByText("dashboard.unreachable · HTTP Error 401")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
    expect(screen.queryByText("dashboard.cards.unifi.now")).toBeNull();
  });

  it("shows an error when the configured site is missing, and finds a site by description", () => {
    mockEndpoints({ "stat/sites": { data: sites(healthyHealth) } });
    const missing = renderCard({ ...baseWidget, site: "Home" });
    expect(screen.getByText("dashboard.unreachable · Site 'Home' not found")).toBeInTheDocument();
    missing.unmount();

    renderCard({ ...baseWidget, site: "Office" });
    expect(screen.queryByText(/not found/)).toBeNull();
    expect(tile("dashboard.cards.unifi.wan")).toBe("dashboard.cards.unifi.down");
  });
});
