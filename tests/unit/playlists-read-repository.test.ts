import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createPlaylistsReadRepository } from "../../src/infra/supabase/playlists-read-repository";

vi.mock("server-only", () => ({}));

describe("playlists read repository", () => {
  it("orders playlists by created_at descending and maps lesson counts", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      expect(url.searchParams.get("order")).toBe("created_at.desc");
      return Response.json([
        {
          id: "00000000-0000-4000-8000-000000000001",
          youtube_playlist_id: "PL123",
          title: "Curso de exemplo",
          created_at: "2026-12-31T12:00:00.000Z",
          lessons: [{ count: 2 }],
        },
      ]);
    });
    const client = createClient("http://127.0.0.1:54321", "test-key", {
      global: { fetch: fetchMock },
    });
    const repository = createPlaylistsReadRepository(client);

    await expect(repository.listPlaylists()).resolves.toEqual([
      {
        id: "00000000-0000-4000-8000-000000000001",
        youtubePlaylistId: "PL123",
        title: "Curso de exemplo",
        createdAt: "2026-12-31T12:00:00.000Z",
        lessonCount: 2,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("orders lessons by position and preserves position gaps", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      expect(url.searchParams.get("order")).toBe("position.asc");
      return Response.json([
        {
          id: "00000000-0000-4000-8000-000000000002",
          youtube_video_id: "video-1",
          title: "Aula 1",
          position: 0,
          duration_seconds: 642,
        },
        {
          id: "00000000-0000-4000-8000-000000000003",
          youtube_video_id: "video-3",
          title: "Aula 3",
          position: 2,
          duration_seconds: 900,
        },
      ]);
    });
    const client = createClient("http://127.0.0.1:54321", "test-key", {
      global: { fetch: fetchMock },
    });
    const repository = createPlaylistsReadRepository(client);

    await expect(
      repository.listLessonsByPlaylistId(
        "00000000-0000-4000-8000-000000000001",
      ),
    ).resolves.toEqual([
      {
        id: "00000000-0000-4000-8000-000000000002",
        youtubeVideoId: "video-1",
        title: "Aula 1",
        position: 0,
        durationSeconds: 642,
      },
      {
        id: "00000000-0000-4000-8000-000000000003",
        youtubeVideoId: "video-3",
        title: "Aula 3",
        position: 2,
        durationSeconds: 900,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
