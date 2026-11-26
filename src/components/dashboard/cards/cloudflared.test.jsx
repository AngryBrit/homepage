// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));

vi.mock("utils/proxy/use-widget-api", () => ({
  default: useWidgetAPI,
}));

import CloudflaredCard from "./cloudflared";

const health = { configured: false, status: "unknown", message: "" };
const service = { name: "Cloudflared" };
const widget = { type: "cloudflared", service_name: "Cloudflared", service_group: "Network", index: 0 };

const edges = [
  { colo_name: "lhr01", client_version: "2025.11.1", origin_ip: "203.0.113.10" },
  { colo_name: "lhr05", client_version: "2025.11.1", origin_ip: "203.0.113.10" },
  { colo_name: "man01", client_version: "2025.11.1", origin_ip: "203.0.113.10" },
  { colo_name: "man01", client_version: "2025.11.1", origin_ip: "203.0.113.10" },
];

function mockApi({ status = "healthy", tunnelConnections = edges, error } = {}) {
  useWidgetAPI.mockImplementation((w, endpoint) => {
    if (error) return { data: undefined, error };
    if (endpoint === "cfd_tunnel") {
      return { data: { success: true, result: { status, connections: tunnelConnections } }, error: undefined };
    }
    if (endpoint === "connections") {
      return {
        data: { success: true, result: [{ version: "2025.11.1", conns: tunnelConnections }] },
        error: undefined,
      };
    }
    return { data: undefined, error: undefined };
  });
}

function stat(container, label) {
  const tile = [...container.querySelectorAll(".dash-stat")].find((el) => el.textContent.endsWith(label));
  return tile?.firstChild;
}

function renderCard() {
  return renderWithProviders(<CloudflaredCard service={service} widget={widget} id="c" health={health} />);
}

describe("dashboard/cards/cloudflared", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders skeletons while loading", () => {
    useWidgetAPI.mockImplementation(() => ({ data: undefined, error: undefined }));
    const { container } = renderCard();
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(3);
    expect(container.querySelector(".dash-note")).toBeNull();
  });

  it("renders edges, colos, origin IP and version for a healthy tunnel", () => {
    mockApi();
    const { container } = renderCard();
    expect(stat(container, "dashboard.cards.cloudflared.edges")).toHaveTextContent("4");
    expect(stat(container, "dashboard.cards.cloudflared.colos")).toHaveTextContent("lhr01, lhr05, man01");
    expect(stat(container, "cloudflared.origin_ip")).toHaveTextContent("203.0.113.10");
    expect(screen.getByText("dashboard.cards.cloudflared.tunnel · 2025.11.1")).toBeInTheDocument();
    const note = container.querySelector(".dash-note");
    expect(note).toHaveTextContent("dashboard.cards.cloudflared.state.healthy");
    expect(note.className).toContain("border-l-(--dash-ok)");
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("marks a degraded tunnel as attention", () => {
    mockApi({ status: "degraded", tunnelConnections: edges.slice(0, 1) });
    const { container } = renderCard();
    expect(container.querySelector(".dash-note").className).toContain("border-l-(--dash-warn)");
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("marks a down tunnel as offline but still shows its data", () => {
    mockApi({ status: "down", tunnelConnections: [] });
    const { container } = renderCard();
    expect(stat(container, "dashboard.cards.cloudflared.edges")).toHaveTextContent("0");
    expect(stat(container, "dashboard.cards.cloudflared.colos")).toHaveTextContent("-");
    expect(container.querySelector(".dash-note").className).toContain("border-l-(--dash-bad)");
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });

  it("shows an error note on API error", () => {
    mockApi({ error: { message: "Invalid data" } });
    renderCard();
    expect(screen.getByText("dashboard.unreachable · Invalid data")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
