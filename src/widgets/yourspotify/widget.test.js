import { describe, expect, it } from "vitest";

import { expectWidgetConfigShape } from "test-utils/widget-config";

import widget, { mapHistory } from "./widget";

describe("yourspotify widget config", () => {
  it("exports a valid widget config", () => {
    expectWidgetConfigShape(widget);
  });

  it("maps recent history to a compact track list", () => {
    expect(widget.mappings.recent.endpoint).toBe("gethistory?number=3&offset=0");
    const raw = Buffer.from(
      JSON.stringify([
        {
          _id: "abc",
          id: "track-1",
          played_at: "2026-11-26T10:00:00.000Z",
          track: { id: "track-1", name: "Song", album: "album-1", artists: ["artist-1"], available_markets: ["GB"] },
          album: {
            name: "Album",
            images: [
              { url: "big.jpg", width: 640 },
              { url: "mid.jpg", width: 300 },
              { url: "small.jpg", width: 64 },
            ],
          },
          artist: { name: "Artist" },
        },
        { id: "track-2", played_at: "2026-11-26T09:00:00.000Z", track: { name: "Other" } },
      ]),
    );

    expect(widget.mappings.recent.map(raw)).toEqual([
      { id: "abc", name: "Song", artist: "Artist", image: "small.jpg", playedAt: "2026-11-26T10:00:00.000Z" },
      {
        id: "track-2-2026-11-26T09:00:00.000Z",
        name: "Other",
        artist: null,
        image: null,
        playedAt: "2026-11-26T09:00:00.000Z",
      },
    ]);
  });

  it("returns an empty list for unexpected history payloads", () => {
    expect(mapHistory(Buffer.from("not json"))).toEqual([]);
    expect(mapHistory(Buffer.from(JSON.stringify({ code: 1 })))).toEqual([]);
  });
});
