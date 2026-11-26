import { describe, expect, it } from "vitest";

import { expectWidgetConfigShape } from "test-utils/widget-config";

import widget from "./widget";

describe("radarr widget config", () => {
  it("exports a valid widget config", () => {
    expectWidgetConfigShape(widget);
  });

  it("sorts active downloads ahead of queued downloads", () => {
    const queue = widget.mappings["queue/details"].map(
      Buffer.from(
        JSON.stringify([
          {
            movieId: 1,
            status: "queued",
            trackedDownloadState: "downloading",
            size: 0,
            sizeleft: 0,
          },
          {
            movieId: 2,
            status: "downloading",
            trackedDownloadState: "downloading",
            size: 100,
            sizeleft: 50,
          },
        ]),
      ),
    );

    expect(queue.map((entry) => entry.movieId)).toEqual([2, 1]);
  });

  it("maps movie counts and titles", () => {
    const movies = widget.mappings.movie.map(
      Buffer.from(
        JSON.stringify([
          { id: 1, title: "A", monitored: true, hasFile: false, isAvailable: true },
          { id: 2, title: "B", monitored: true, hasFile: true },
          { id: 3, title: "C", monitored: true, hasFile: false, isAvailable: false },
        ]),
      ),
    );

    expect(movies).toEqual({
      wanted: 1,
      have: 1,
      missing: 2,
      all: [
        { title: "A", id: 1 },
        { title: "B", id: 2 },
        { title: "C", id: 3 },
      ],
    });
  });

  it("maps queue items with import problems to their first status message", () => {
    const issues = widget.mappings["queue/issues"].map(
      Buffer.from(
        JSON.stringify([
          { id: 1, movieId: 7, title: "Ok.Release", trackedDownloadStatus: "ok", statusMessages: [] },
          {
            id: 2,
            movieId: 8,
            title: "Stuck.Release",
            trackedDownloadStatus: "warning",
            statusMessages: [{ title: "Stuck.Release", messages: ["No files found are eligible for import"] }],
          },
          {
            id: 3,
            movieId: 9,
            title: "Bad.Release",
            trackedDownloadStatus: "error",
            statusMessages: [{ title: "Failed" }],
          },
        ]),
      ),
    );

    expect(issues).toEqual([
      {
        id: 2,
        movieId: 8,
        title: "Stuck.Release",
        trackedDownloadStatus: "warning",
        message: "No files found are eligible for import",
      },
      { id: 3, movieId: 9, title: "Bad.Release", trackedDownloadStatus: "error", message: "Failed" },
    ]);
  });

  it("adds a health mapping without changing the queue/details endpoint", () => {
    expect(widget.mappings.health.endpoint).toBe("health");
    expect(widget.mappings["queue/issues"].endpoint).toBe("queue/details");
  });
});
