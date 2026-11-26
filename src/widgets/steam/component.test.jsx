// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "test-utils/render-with-providers";
import { expectBlockValue } from "test-utils/widget-assertions";

const { useWidgetAPI } = vi.hoisted(() => ({ useWidgetAPI: vi.fn() }));
vi.mock("utils/proxy/use-widget-api", () => ({ default: useWidgetAPI }));

import Component, { personaState } from "./component";

const service = { widget: { type: "steam" } };

function mockEndpoints(responses) {
  useWidgetAPI.mockImplementation((_widget, endpoint) => responses[endpoint] ?? { data: undefined });
}

describe("widgets/steam/component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps persona states", () => {
    expect(personaState({ personastate: 0 })).toBe("offline");
    expect(personaState({ personastate: 1 })).toBe("online");
    expect(personaState({ personastate: 6 })).toBe("play");
    expect(personaState({ personastate: 42 })).toBe("offline");
    expect(personaState(undefined)).toBe("offline");
  });

  it("renders placeholders while loading", () => {
    mockEndpoints({ summary: { data: { response: { players: [] } } } });

    const { container } = renderWithProviders(<Component service={service} />, { settings: {} });

    expect(container.querySelectorAll(".service-block")).toHaveLength(4);
    expect(screen.getByText("steam.status")).toBeInTheDocument();
    expect(screen.getByText("steam.hours")).toBeInTheDocument();
    expect(useWidgetAPI.mock.calls.map(([, endpoint]) => endpoint)).toEqual(["summary", "recent"]);
  });

  it("renders the player status and two-week totals", () => {
    mockEndpoints({
      summary: { data: { response: { players: [{ personastate: 1, gameextrainfo: "Factorio" }] } } },
      recent: {
        data: {
          response: {
            games: [{ appid: 1, playtime_2weeks: 90 }, { appid: 2, playtime_2weeks: 30 }, { appid: 3 }],
          },
        },
      },
    });

    const { container } = renderWithProviders(<Component service={service} />, { settings: {} });

    expectBlockValue(container, "steam.status", "steam.online");
    expectBlockValue(container, "steam.playing", "Factorio");
    expectBlockValue(container, "steam.games", 3);
    expectBlockValue(container, "steam.hours", 2);
  });

  it("shows nothing playing when the player is not in a game", () => {
    mockEndpoints({
      summary: { data: { response: { players: [{ personastate: 0 }] } } },
      recent: { data: { response: {} } },
    });

    const { container } = renderWithProviders(<Component service={service} />, { settings: {} });

    expectBlockValue(container, "steam.status", "steam.offline");
    expectBlockValue(container, "steam.playing", "steam.nothing");
    expectBlockValue(container, "steam.games", 0);
  });

  it("renders an error from either endpoint", () => {
    mockEndpoints({
      summary: { data: undefined },
      recent: { data: undefined, error: { message: "Forbidden" } },
    });

    renderWithProviders(<Component service={service} />, { settings: { hideErrors: false } });

    expect(screen.getAllByText(/widget\.api_error/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Forbidden")).toBeInTheDocument();
  });
});
