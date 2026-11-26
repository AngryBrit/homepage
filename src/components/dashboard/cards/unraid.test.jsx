// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import UnraidCard from "./unraid";

const service = { name: "Tower" };
const widget = { type: "unraid", service_name: "Tower", service_group: "Infra", index: 0 };

const GiB = 1024 ** 3;

const dashboard = (overrides = {}) => ({
  arrayState: "STARTED",
  array: { used: 624 * GiB, total: 1000 * GiB, free: 376 * GiB, percent: 62.4 },
  pools: [
    { name: "cache", status: "DISK_OK", used: 150 * GiB, total: 200 * GiB, free: 50 * GiB, percent: 75 },
    { name: "nvme", status: "DISK_OK", used: 0, total: 0, free: 0, percent: null },
  ],
  diskErrors: 0,
  disksWithProblems: 0,
  cpu: { percent: 12.5, brand: "AMD Ryzen 9 5900X", cores: 12, threads: 24 },
  memory: { total: 32 * GiB, used: 8 * GiB, percent: 25 },
  bootTime: new Date(Date.now() - 3 * 86400000).toISOString(),
  hostname: "tower",
  notifications: { unread: { info: 0, warning: 0, alert: 0, total: 0 }, items: [] },
  ...overrides,
});

function mockEndpoints(responses) {
  useWidgetAPI.mockImplementation((_widget, endpoint) => responses[endpoint] ?? { data: undefined });
}

function renderCard(svc = service) {
  return renderWithProviders(
    <UnraidCard service={svc} widget={widget} id="dash-infra-tower" health={{ status: "unknown" }} />,
    { settings: {} },
  );
}

const rowFor = (container, title) =>
  [...container.querySelectorAll(".dash-system-row")].find((row) => row.textContent.startsWith(title));

describe("dashboard/cards/unraid", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requests the dashboard and docker endpoints", () => {
    mockEndpoints({});
    renderCard();

    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "dashboard", { refreshInterval: 30000 });
    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "docker", { refreshInterval: 30000 });
  });

  it("shows skeletons while loading", () => {
    mockEndpoints({});
    const { container } = renderCard();

    expect(screen.getByText("Tower")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
    expect(container.querySelectorAll("div.animate-pulse")).toHaveLength(3);
    expect(container.querySelector(".dash-system-row")).toBeNull();
  });

  it("shows an error note and offline status", () => {
    mockEndpoints({ dashboard: { data: undefined, error: { message: "Error calling Unraid API." } } });
    renderCard();

    expect(screen.getByText("dashboard.unreachable · Error calling Unraid API.")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });

  it("renders array usage, pools and system rows when healthy", () => {
    mockEndpoints({
      dashboard: { data: dashboard() },
      docker: { data: { updatesSupported: true, containers: [{ name: "plex", updateAvailable: false }] } },
    });
    const { container } = renderCard();

    expect(screen.getByText("62%")).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.unraid.arrayUsage")).toBeInTheDocument();
    expect(screen.getByText("dashboard.cards.unraid.storage · tower")).toBeInTheDocument();
    expect(screen.getByText("cache")).toBeInTheDocument();
    expect(screen.getByText("nvme")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();

    expect(rowFor(container, "dashboard.cards.unraid.alertsTitle").textContent).toContain(
      "dashboard.cards.unraid.noAlerts",
    );
    expect(rowFor(container, "dashboard.cards.unraid.appUpdates").textContent).toContain(
      "dashboard.cards.unraid.allUpToDate",
    );
    const cpu = rowFor(container, "unraid.cpu");
    expect(cpu.textContent).toContain("AMD Ryzen 9 5900X");
    expect(cpu.textContent).toContain("12.5");
    const memory = rowFor(container, "dashboard.cards.unraid.memory");
    expect(memory.textContent).toContain("dashboard.cards.unraid.ofTotalUsed");
    expect(memory.textContent).toContain("25");
    expect(rowFor(container, "dashboard.cards.unraid.uptime")).toBeTruthy();
  });

  it("flags alerts, app updates, full pools and a stopped array as attention", () => {
    mockEndpoints({
      dashboard: {
        data: dashboard({
          arrayState: "STOPPED",
          disksWithProblems: 1,
          pools: [{ name: "cache", used: 96, total: 100, free: 4, percent: 96 }],
          notifications: {
            unread: { info: 1, warning: 2, alert: 1, total: 4 },
            items: [
              { id: "i", importance: "INFO", subject: "Info only" },
              { id: "a", importance: "ALERT", subject: "Disk 2 disabled", description: "Check the cable" },
            ],
          },
        }),
      },
      docker: {
        data: {
          updatesSupported: true,
          containers: [
            { name: "plex", updateAvailable: true },
            { name: "sonarr", updateAvailable: true },
            { name: "radarr", updateAvailable: false },
          ],
        },
      },
    });
    const { container } = renderCard({ ...service, description: "Main server" });

    expect(screen.getByText("Main server")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
    expect(screen.getByText("(unraid.STOPPED)")).toBeInTheDocument();

    const alerts = rowFor(container, "dashboard.cards.unraid.alertsTitle");
    expect(alerts.textContent).toContain("Disk 2 disabled · Check the cable");
    expect(alerts.textContent).toContain("3");
    expect(alerts.className).toContain("border-l-(--dash-bad)");

    const updates = rowFor(container, "dashboard.cards.unraid.appUpdates");
    expect(updates.textContent).toContain("plex, sonarr");
    expect(updates.textContent).toContain("2");
    expect(updates.className).toContain("border-l-(--dash-warn)");
  });

  it("counts non-info notifications when there is no unread overview", () => {
    mockEndpoints({
      dashboard: {
        data: dashboard({
          notifications: {
            unread: null,
            items: [{ id: "w", importance: "WARNING", subject: "Fan slow" }],
          },
        }),
      },
    });
    const { container } = renderCard();

    const alerts = rowFor(container, "dashboard.cards.unraid.alertsTitle");
    expect(alerts.textContent).toContain("Fan slow");
    expect(alerts.className).toContain("border-l-(--dash-warn)");
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("hides the app updates row when the API can't report updates and shows dashes for missing values", () => {
    mockEndpoints({
      dashboard: {
        data: dashboard({
          array: { used: null, total: null, free: null, percent: null },
          cpu: { percent: null, brand: null },
          memory: { total: null, used: 10, percent: null },
          bootTime: null,
        }),
      },
      docker: { data: { updatesSupported: false, containers: [{ name: "plex", updateAvailable: null }] } },
    });
    const { container } = renderCard();

    expect(rowFor(container, "dashboard.cards.unraid.appUpdates")).toBeUndefined();
    expect(rowFor(container, "dashboard.cards.unraid.uptime")).toBeUndefined();
    expect(rowFor(container, "unraid.cpu").textContent).toBe("unraid.cpu-");
    expect(rowFor(container, "dashboard.cards.unraid.memory").textContent).toBe("dashboard.cards.unraid.memory-");
    expect(screen.getAllByText("-").length).toBeGreaterThanOrEqual(3);
  });
});
