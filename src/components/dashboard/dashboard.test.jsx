import { describe, expect, it, vi } from "vitest";

// keep the import light: only the pure helpers are tested here
vi.mock("components/bookmarks/group", () => ({ default: () => null }));
vi.mock("components/toggles/revalidate", () => ({ default: () => null }));
vi.mock("components/widgets/widget", () => ({ default: () => null }));
vi.mock("./header", () => ({ default: () => null }));
vi.mock("./running-apps", () => ({ default: () => null }));

import { orderGroups, splitServices } from "./dashboard";

describe("dashboard/dashboard orderGroups", () => {
  const services = [{ name: "Media" }, { name: "Network" }, { name: "Home" }];

  it("puts groups named in the layout first, in layout order", () => {
    expect(orderGroups(services, { Home: {}, Missing: {}, Media: {} }).map((g) => g.name)).toEqual([
      "Home",
      "Media",
      "Network",
    ]);
  });

  it("keeps the original order without a layout", () => {
    expect(orderGroups(services, undefined).map((g) => g.name)).toEqual(["Media", "Network", "Home"]);
    expect(orderGroups(services, null).map((g) => g.name)).toEqual(["Media", "Network", "Home"]);
    expect(orderGroups()).toEqual([]);
  });
});

describe("dashboard/dashboard splitServices", () => {
  const unraid = { name: "Tower", widgets: [{ type: "unraid" }] };
  const unifi = { name: "Gateway", widgets: [{ type: "unifi" }] };
  const sonarr = { name: "Sonarr", widgets: [{ type: "sonarr" }] };
  const plain = { name: "Plain" };

  it("pulls unraid and unifi services into the hero row", () => {
    const { hero, groups } = splitServices([{ name: "Infra", services: [unraid, sonarr, unifi], groups: [] }]);

    expect(hero).toEqual([
      { service: unraid, groupName: "Infra" },
      { service: unifi, groupName: "Infra" },
    ]);
    expect(groups).toEqual([{ name: "Infra", services: [sonarr], groups: [] }]);
  });

  it("honours dashboard: hero, card and hide overrides", () => {
    const heroSonarr = { ...sonarr, dashboard: "hero" };
    const cardUnraid = { ...unraid, dashboard: "card" };
    const hiddenUnifi = { ...unifi, dashboard: "hide" };
    const hiddenPlain = { ...plain, dashboard: "hide" };

    const { hero, groups } = splitServices([
      { name: "G", services: [heroSonarr, cardUnraid, hiddenUnifi, hiddenPlain, plain] },
    ]);

    expect(hero).toEqual([{ service: heroSonarr, groupName: "G" }]);
    expect(groups).toEqual([{ name: "G", services: [cardUnraid, plain], groups: [] }]);
  });

  it("walks nested subgroups and removes groups left empty", () => {
    const { hero, groups } = splitServices([
      {
        name: "Top",
        services: [],
        groups: [
          { name: "Hardware", services: [unraid], groups: [] },
          {
            name: "Apps",
            services: [],
            groups: [
              { name: "Media", services: [sonarr], groups: [] },
              { name: "Empty", services: [], groups: [] },
            ],
          },
        ],
      },
      { name: "OnlyHero", services: [unifi] },
      { name: "OnlyHidden", services: [{ ...plain, dashboard: "hide" }] },
    ]);

    expect(hero).toEqual([
      { service: unraid, groupName: "Hardware" },
      { service: unifi, groupName: "OnlyHero" },
    ]);
    expect(groups).toEqual([
      {
        name: "Top",
        services: [],
        groups: [
          {
            name: "Apps",
            services: [],
            groups: [{ name: "Media", services: [sonarr], groups: [] }],
          },
        ],
      },
    ]);
  });

  it("uses the first widget with a dashboard card to decide", () => {
    const mixed = { name: "Mixed", widgets: [{ type: "unknown-widget" }, { type: "unifi" }] };
    const sonarrFirst = { name: "SonarrFirst", widgets: [{ type: "sonarr" }, { type: "unraid" }] };

    const { hero, groups } = splitServices([{ name: "G", services: [mixed, sonarrFirst] }]);

    expect(hero.map((h) => h.service.name)).toEqual(["Mixed"]);
    expect(groups[0].services.map((s) => s.name)).toEqual(["SonarrFirst"]);
  });
});
