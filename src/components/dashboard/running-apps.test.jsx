// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useSWR, useWidgetAPI } = vi.hoisted(() => ({ useSWR: vi.fn(), useWidgetAPI: vi.fn() }));
vi.mock("swr", () => ({ default: useSWR }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import RunningApps, { mergeApps } from "./running-apps";
import { DashboardStatusProvider, useDashboardStatuses } from "./status-context";

describe("dashboard/running-apps mergeApps", () => {
  it("merges unraid container info into docker rows by name", () => {
    const rows = mergeApps(
      [
        { name: "plex", state: "running", cpu: 1, mem: 10 },
        { name: "sonarr", state: "running", cpu: 2, mem: 20 },
      ],
      [
        { name: "plex", state: "running", updateAvailable: true, autoStart: true },
        { name: "db", state: "exited", status: "Exited", image: "postgres", updateAvailable: null, autoStart: true },
      ],
    );

    expect(rows).toEqual([
      { name: "plex", state: "running", cpu: 1, mem: 10, updateAvailable: true, autoStart: true },
      { name: "sonarr", state: "running", cpu: 2, mem: 20 },
      { name: "db", state: "exited", status: "Exited", image: "postgres", updateAvailable: null, autoStart: true },
    ]);
  });

  it("handles either source missing", () => {
    expect(mergeApps(null, undefined)).toEqual([]);
    expect(mergeApps([{ name: "a", state: "running" }], null)).toEqual([{ name: "a", state: "running" }]);
  });
});

const dockerApps = {
  host: { cpus: 4, memory: 8e9 },
  apps: [
    { name: "plex", state: "running", cpu: 5, mem: 500, rxRate: 125000, txRate: null, version: "1.40" },
    { name: "sonarr", state: "running", cpu: 2, mem: 900, rxRate: 0, txRate: 0, version: "4.0" },
    { name: "alpha", state: "running", cpu: 1, mem: 900, version: "1" },
    { name: "old", state: "exited", status: "Exited (0)", version: "latest" },
    { name: "secret", state: "running", cpu: 50, mem: 5000, version: "x" },
  ],
};

const services = [
  {
    name: "Infra",
    services: [],
    groups: [{ name: "Hardware", services: [{ name: "Tower", widgets: [{ type: "unraid", index: 0 }] }] }],
  },
];

function renderApps(options = {}, { docker = { data: dockerApps }, unraid = { data: undefined } } = {}) {
  useSWR.mockReturnValue(docker);
  useWidgetAPI.mockReturnValue(unraid);
  return render(
    <DashboardStatusProvider>
      <RunningApps options={{ hide: ["secret"], ...options }} services={services} />
      <Statuses />
    </DashboardStatusProvider>,
  );
}

function Statuses() {
  const statuses = useDashboardStatuses();
  return <pre data-testid="statuses">{JSON.stringify(statuses)}</pre>;
}

const rowNames = (container) =>
  [...container.querySelectorAll("tbody tr")].map((tr) => tr.querySelector("td").textContent);

describe("dashboard/running-apps RunningApps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requests docker apps and the unraid docker endpoint", () => {
    renderApps({ server: "my host" });

    expect(useSWR).toHaveBeenCalledWith("/api/dashboard/apps?server=my%20host", { refreshInterval: 30000 });
    expect(useWidgetAPI).toHaveBeenCalledWith({ type: "unraid", index: 0 }, "docker", { refreshInterval: 30000 });
  });

  it("skips docker when disabled and unraid when there is no unraid widget", () => {
    useSWR.mockReturnValue({});
    useWidgetAPI.mockReturnValue({});
    render(<RunningApps options={{ docker: false }} services={[{ name: "G", services: [{ name: "x" }] }]} />);

    expect(useSWR).toHaveBeenCalledWith(null, { refreshInterval: 30000 });
    expect(useWidgetAPI).toHaveBeenCalledWith({}, "", { refreshInterval: 30000 });
  });

  it("shows running apps sorted by memory, hiding stopped and hidden ones", () => {
    const { container } = renderApps();

    expect(rowNames(container)).toEqual(["alpha", "sonarr", "plex"]);
    expect(screen.queryByText("secret")).toBeNull();
    expect(screen.queryByText("old")).toBeNull();
    expect(screen.getByText("dashboard.apps.cpu")).toBeInTheDocument();
    expect(screen.getByText("1.40")).toBeInTheDocument();
    // 125000 B/s -> 1 Mbps; null tx rate shows an ellipsis
    const plexRow = [...container.querySelectorAll("tbody tr")].find((tr) => tr.textContent.startsWith("plex"));
    expect(plexRow.textContent).toContain("↓ 1 ↑ … Mbps");
  });

  it("shows stopped apps after running ones when showStopped is set", () => {
    const { container } = renderApps({ showStopped: true });

    expect(rowNames(container)).toEqual(["alpha", "sonarr", "plex", "old"]);
    expect(screen.getByText("docker.exited")).toBeInTheDocument();
  });

  it("shows update pills from the unraid API", () => {
    const { container } = renderApps(
      {},
      {
        unraid: {
          data: {
            updatesSupported: true,
            containers: [
              { name: "plex", state: "running", updateAvailable: true, autoStart: true },
              { name: "sonarr", state: "running", updateAvailable: false, autoStart: true },
            ],
          },
        },
      },
    );

    const plexRow = [...container.querySelectorAll("tbody tr")].find((tr) => tr.textContent.startsWith("plex"));
    const sonarrRow = [...container.querySelectorAll("tbody tr")].find((tr) => tr.textContent.startsWith("sonarr"));
    expect(plexRow.textContent).toContain("dashboard.apps.updateAvailable");
    expect(sonarrRow.textContent).toContain("dashboard.apps.upToDate");
    expect(screen.getByText("dashboard.apps.updates")).toBeInTheDocument();
    expect(JSON.parse(screen.getByTestId("statuses").textContent)).toEqual({});
  });

  it("reports stopped autostart containers as needing attention", () => {
    renderApps(
      {},
      {
        unraid: {
          data: {
            containers: [
              { name: "db", state: "exited", autoStart: true },
              { name: "secret", state: "exited", autoStart: true },
              { name: "manual", state: "exited", autoStart: false },
            ],
          },
        },
      },
    );

    expect(JSON.parse(screen.getByTestId("statuses").textContent)).toEqual({
      "dash-running-apps": { name: "dashboard.apps.title", status: "attention", message: "dashboard.apps.stopped" },
    });
  });

  it("works from unraid alone without docker stats columns", () => {
    const { container } = renderApps(
      { docker: false },
      {
        docker: { data: undefined },
        unraid: { data: { containers: [{ name: "plex", state: "running", updateAvailable: null }] } },
      },
    );

    expect(rowNames(container)).toEqual(["plex"]);
    expect(screen.queryByText("dashboard.apps.cpu")).toBeNull();
    expect(screen.getByText("-")).toBeInTheDocument();
  });

  it("shows a loading skeleton and then an error", () => {
    const loading = renderApps({}, { docker: { data: undefined } });
    expect(loading.container.querySelector(".animate-pulse")).not.toBeNull();
    loading.unmount();

    renderApps({}, { docker: { data: undefined, error: { message: "socket hang up" } } });
    expect(screen.getByText("dashboard.unreachable · socket hang up")).toBeInTheDocument();
  });

  it("shows the error from a docker error payload", () => {
    renderApps({}, { docker: { data: { error: "Docker server 'x' is not in docker.yaml" } } });

    expect(screen.getByText("dashboard.unreachable · Docker server 'x' is not in docker.yaml")).toBeInTheDocument();
    expect(document.querySelector("table")).toBeNull();
  });
});
