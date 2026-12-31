import { describe, expect, it, vi } from "vitest";
import { createYouTubePlaylistClient } from "../../src/infra/youtube/youtube-playlist-client";

vi.mock("server-only", () => ({}));

describe("createYouTubePlaylistClient.getVideoDurations", () => {
  it("maps ISO 8601 YouTube durations to seconds", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: "video-1",
            contentDetails: { duration: "PT1H2M3S" },
          },
          {
            id: "video-2",
            contentDetails: { duration: "PT4M" },
          },
        ],
      }),
    );
    const client = createYouTubePlaylistClient({
      apiKey: "test-youtube-key",
      fetchImpl,
    });

    await expect(
      client.getVideoDurations(["video-1", "video-2"]),
    ).resolves.toEqual(
      new Map([
        ["video-1", 3723],
        ["video-2", 240],
      ]),
    );
  });

  it("converts timed out fetches to a safe timeout error", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new DOMException("request to https://...?key=secret", "TimeoutError");
    });
    const client = createYouTubePlaylistClient({
      apiKey: "test-youtube-key",
      fetchImpl,
    });

    await expect(client.getPlaylist("PL123")).rejects.toMatchObject({
      name: "YouTubeApiError",
      status: 504,
      reason: "timeout",
      message: "The YouTube API request timed out.",
    });
  });
});
