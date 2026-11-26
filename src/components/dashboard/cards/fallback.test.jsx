// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

vi.mock("components/services/widget", () => ({
  default: ({ widget }) => <div data-testid="classic-widget">{widget.type}</div>,
}));

import FallbackCard from "./fallback";

const statValue = (label) => screen.getByText(label).previousSibling.textContent;

function renderCard(service, health) {
  return renderWithProviders(<FallbackCard service={service} id="dash-g-svc" health={health} />, { settings: {} });
}

const unknownHealth = { configured: false, status: "unknown", message: "", uptime: null };

describe("dashboard/cards/fallback", () => {
  it("renders classic widget blocks for widgets without a dashboard card", () => {
    renderCard(
      {
        name: "Gotify",
        widgets: [
          { type: "gotify", index: 0 },
          { type: "other", index: 1 },
        ],
      },
      unknownHealth,
    );

    expect(screen.getByText("Gotify")).toBeInTheDocument();
    expect(screen.getAllByTestId("classic-widget").map((el) => el.textContent)).toEqual(["gotify", "other"]);
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
    expect(screen.queryByText("dashboard.health.latency")).toBeNull();
  });

  it("shows a health warning under widgets when checks report a problem", () => {
    const { container } = renderCard(
      { name: "Gotify", ping: "host", widgets: [{ type: "gotify", index: 0 }] },
      { configured: true, status: "offline", message: "Host not responding to ping", uptime: null },
    );

    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
    expect(container.querySelector(".dash-note").textContent).toBe("Host not responding to ping");
  });

  it("shows loading tiles for a ping-only service", () => {
    const { container } = renderCard({ name: "Router", ping: "10.0.0.1" }, { ...unknownHealth, configured: true });

    expect(screen.getByText("dashboard.health.latency")).toBeInTheDocument();
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(3);
  });

  it("shows latency, status and uptime for a ping-only service", () => {
    renderCard(
      { name: "Router", ping: "10.0.0.1" },
      { configured: true, status: "online", message: "", latency: 12.6, uptime: 99.4 },
    );

    expect(statValue("dashboard.health.latency")).toBe("13dashboard.units.ms");
    expect(statValue("dashboard.health.status")).toBe("dashboard.status.online");
    expect(statValue("dashboard.health.uptime")).toBe("99%");
    expect(screen.getAllByText("dashboard.status.online")).toHaveLength(2);
  });

  it("shows the HTTP status for a site monitor and dashes when offline", () => {
    const { container } = renderCard(
      { name: "Site", siteMonitor: "http://site" },
      { configured: true, status: "offline", message: "HTTP 503", latency: 30, httpStatus: 503, uptime: 50 },
    );

    expect(statValue("dashboard.health.status")).toBe("503");
    expect(screen.getByText("503").className).toContain("text-(--dash-bad)");
    expect(container.querySelector(".dash-note")).toBeNull();

    const offline = renderCard(
      { name: "Down", siteMonitor: "http://down" },
      { configured: true, status: "offline", message: "HTTP check failed", uptime: 0 },
    );
    const stats = [...offline.container.querySelectorAll(".dash-stat")].map((el) => el.firstChild.textContent);
    expect(stats).toEqual(["-", "-", "0%"]);
  });

  it("shows the container state for a container-only service", () => {
    const { container } = renderCard(
      { name: "DB", container: "postgres" },
      { configured: true, status: "offline", message: "Container exited", containerState: "exited", uptime: null },
    );

    const note = container.querySelector(".dash-note");
    expect(note.textContent).toBe("dashboard.health.container");
    expect(note.className).toContain("border-l-(--dash-bad)");
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });

  it("uses an ok note for a running container", () => {
    const { container } = renderCard(
      { name: "DB", container: "postgres" },
      { configured: true, status: "online", message: "", containerState: "running", uptime: null },
    );

    expect(container.querySelector(".dash-note").className).toContain("border-l-(--dash-ok)");
  });
});
