import { describe, expect, it } from "vitest";
import { parseYouTubePlaylistId } from "../../src/domain/playlists/parse-youtube-playlist-id";

describe("parseYouTubePlaylistId", () => {
  it("extracts a playlist ID from a playlist URL", () => {
    expect(
      parseYouTubePlaylistId("https://www.youtube.com/playlist?list=PL123"),
    ).toBe("PL123");
  });

  it("extracts the list parameter from a watch URL with extra parameters", () => {
    expect(
      parseYouTubePlaylistId(
        "https://youtube.com/watch?v=xyz&list=PL123&index=2&t=30s",
      ),
    ).toBe("PL123");
  });

  it("accepts a direct playlist ID", () => {
    expect(parseYouTubePlaylistId("PL123")).toBe("PL123");
  });

  it("accepts a playlist ID containing YouTube's hyphen character", () => {
    const playlistId = "PL-cWjvjoSJcfJlqkslFShpGb5aoh6ZnCq";

    expect(parseYouTubePlaylistId(playlistId)).toBe(playlistId);
  });

  it.each([
    ["empty input", ""],
    ["whitespace input", "   "],
    ["malformed URL", "https://[invalid"],
    ["non-YouTube domain", "https://example.com/playlist?list=PL123"],
    [
      "lookalike domain",
      "https://youtube.com.evil.example/playlist?list=PL123",
    ],
    ["URL without list parameter", "https://www.youtube.com/watch?v=xyz"],
    ["empty list parameter", "https://www.youtube.com/playlist?list="],
    ["invalid direct ID", "PL 123"],
  ])("rejects %s", (_case, input) => {
    expect(() => parseYouTubePlaylistId(input)).toThrow();
  });
});
