// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));

vi.mock("utils/proxy/use-widget-api", () => ({
  default: useWidgetAPI,
}));

import AuthentikCard from "./authentik";

const health = { configured: false, status: "unknown", message: "" };
const service = { name: "Authentik" };
const widget = { type: "authentik", version: 2, service_name: "Authentik", service_group: "Network", index: 0 };

function mockApi(overrides = {}) {
  const responses = {
    users: { pagination: { count: 12 } },
    datav2: [
      { action: "login", count: 5 },
      { action: "login_failed", count: 2 },
      { action: "login_failed", count: 1 },
    ],
    version: { version_current: "2025.10.2", version_latest: "2025.10.2", outdated: false },
    outposts: { pagination: { count: 2 } },
    ...overrides,
  };
  useWidgetAPI.mockImplementation((w, endpoint) => {
    const value = responses[endpoint];
    if (value instanceof Error) return { data: undefined, error: value };
    return { data: value, error: undefined };
  });
}

function stat(container, label) {
  const tile = [...container.querySelectorAll(".dash-stat")].find((el) => el.textContent.endsWith(label));
  return tile?.firstChild;
}

function renderCard(props = {}) {
  return renderWithProviders(<AuthentikCard service={service} widget={widget} id="a" health={health} {...props} />);
}

describe("dashboard/cards/authentik", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders skeletons while loading", () => {
    useWidgetAPI.mockImplementation(() => ({ data: undefined, error: undefined }));
    const { container } = renderCard();
    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(3);
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
  });

  it("renders users, outposts, failed logins and version", () => {
    mockApi();
    const { container } = renderCard();
    expect(stat(container, "authentik.users")).toHaveTextContent("12");
    expect(stat(container, "dashboard.cards.authentik.outposts")).toHaveTextContent("2");
    expect(stat(container, "dashboard.cards.authentik.failed")).toHaveTextContent("3");
    expect(screen.getByText("dashboard.cards.authentik.sso · 2025.10.2")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
    expect(container.querySelector(".dash-note")).toBeNull();
  });

  it("uses v1 login_failed data when version is not 2", () => {
    mockApi({ login_failed: [{ x_cord: Date.now() - 1000, y_cord: 4 }] });
    const { container } = renderCard({ widget: { ...widget, version: null } });
    expect(stat(container, "dashboard.cards.authentik.failed")).toHaveTextContent("4");
  });

  it("flags an available update as attention", () => {
    mockApi({ version: { version_current: "2025.10.2", version_latest: "2025.12.1", outdated: true } });
    renderCard();
    expect(screen.getByText("dashboard.cards.authentik.updateAvailable")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("keeps working when the version and outpost endpoints fail", () => {
    mockApi({ version: new Error("forbidden"), outposts: new Error("forbidden") });
    const { container } = renderCard();
    expect(stat(container, "dashboard.cards.authentik.outposts")).toHaveTextContent("-");
    expect(screen.getByText("dashboard.cards.authentik.sso")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("shows an error note and offline status on API error", () => {
    mockApi({ users: new Error("boom") });
    renderCard();
    expect(screen.getByText("dashboard.unreachable · boom")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
