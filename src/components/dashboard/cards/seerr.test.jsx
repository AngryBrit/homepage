// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import SeerrCard from "./seerr";

const service = { name: "Jellyseerr" };
const widget = { type: "jellyseerr", service_name: "Jellyseerr", service_group: "Media", index: 0 };

function renderCard() {
  return renderWithProviders(
    <SeerrCard service={service} widget={widget} id="dash-media-jellyseerr" health={{ status: "unknown" }} />,
    { settings: {} },
  );
}

const statValue = (label) => screen.getByText(label).previousSibling.textContent;

describe("dashboard/cards/seerr", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows skeleton tiles while loading", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: undefined });
    const { container } = renderCard();

    expect(container.querySelectorAll(".dash-stat .animate-pulse")).toHaveLength(3);
    expect(screen.getByText("dashboard.status.unknown")).toBeInTheDocument();
    expect(useWidgetAPI).toHaveBeenCalledWith(widget, "request/count");
  });

  it("renders request counts with no note when nothing is pending", () => {
    useWidgetAPI.mockReturnValue({ data: { pending: 0, approved: 3, processing: 2, available: 40 } });
    const { container } = renderCard();

    expect(statValue("seerr.pending")).toBe("0");
    expect(statValue("seerr.processing")).toBe("2");
    expect(statValue("seerr.available")).toBe("40");
    expect(container.querySelector(".dash-note")).toBeNull();
    expect(screen.getByText("dashboard.status.online")).toBeInTheDocument();
  });

  it("flags pending requests for approval", () => {
    useWidgetAPI.mockReturnValue({ data: { pending: 3, approved: 0, processing: 0, available: 1 } });
    const { container } = renderCard();

    expect(statValue("seerr.pending")).toBe("3");
    const note = container.querySelector(".dash-note");
    expect(note.textContent).toBe("dashboard.cards.seerr.pendingApproval");
    expect(note.className).toContain("border-l-(--dash-warn)");
    expect(screen.getByText("dashboard.status.attention")).toBeInTheDocument();
  });

  it("shows an error note and offline status when the request fails", () => {
    useWidgetAPI.mockReturnValue({ data: undefined, error: { message: "Invalid API key" } });
    renderCard();

    expect(screen.getByText("dashboard.unreachable · Invalid API key")).toBeInTheDocument();
    expect(screen.getByText("dashboard.status.offline")).toBeInTheDocument();
  });
});
