import { describe, expect, it } from "vitest";
import { mapPlaylistItemsToLessons } from "../../src/domain/playlists/import-playlist";

describe("mapPlaylistItemsToLessons", () => {
  it("filters unavailable videos and preserves their original playlist positions", () => {
    const lessons = mapPlaylistItemsToLessons([
      {
        videoId: "video-1",
        title: "Aula 1",
        thumbnailUrl: "https://img.youtube.com/1.jpg",
        durationSeconds: 240,
        position: 0,
      },
      {
        videoId: null,
        title: "Private video",
        thumbnailUrl: null,
        durationSeconds: 0,
        position: 1,
      },
      {
        videoId: null,
        title: "Deleted video",
        thumbnailUrl: null,
        durationSeconds: 0,
        position: 2,
      },
      {
        videoId: "video-4",
        title: "Aula 4",
        thumbnailUrl: "https://img.youtube.com/4.jpg",
        durationSeconds: 360,
        position: 3,
      },
    ]);

    expect(lessons).toEqual([
      {
        youtubeVideoId: "video-1",
        title: "Aula 1",
        position: 0,
        durationSeconds: 240,
      },
      {
        youtubeVideoId: "video-4",
        title: "Aula 4",
        position: 3,
        durationSeconds: 360,
      },
    ]);
  });

  it("keeps the original position when a video appears after a page boundary", () => {
    const lessons = mapPlaylistItemsToLessons([
      {
        videoId: "page-one-video",
        title: "Aula da primeira página",
        thumbnailUrl: null,
        durationSeconds: 120,
        position: 49,
      },
      {
        videoId: null,
        title: "Private video",
        thumbnailUrl: null,
        durationSeconds: 0,
        position: 50,
      },
      {
        videoId: "page-two-video",
        title: "Aula da segunda página",
        thumbnailUrl: null,
        durationSeconds: 180,
        position: 51,
      },
    ]);

    expect(lessons.map(({ position }) => position)).toEqual([49, 51]);
  });
});
