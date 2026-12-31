import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlaylistReadHandlers } from "../../src/app/api/playlists/read-handlers";

vi.mock("server-only", () => ({}));

const playlistId = "00000000-0000-4000-8000-000000000001";

type PlaylistSummary = {
  id: string;
  youtubePlaylistId: string;
  title: string;
  createdAt: string;
  lessonCount: number;
};

type Playlist = Pick<PlaylistSummary, "id" | "youtubePlaylistId" | "title">;

type Lesson = {
  id: string;
  youtubeVideoId: string;
  title: string;
  position: number;
  durationSeconds: number;
};

function createRepository(options: {
  playlists?: PlaylistSummary[];
  playlist?: Playlist | null;
  lessons?: Lesson[];
  listPlaylistsError?: Error;
} = {}) {
  return {
    listPlaylists: vi.fn(async () => {
      if (options.listPlaylistsError) {
        throw options.listPlaylistsError;
      }
      return options.playlists ?? [];
    }),
    findPlaylistById: vi.fn(async () => options.playlist ?? null),
    listLessonsByPlaylistId: vi.fn(async () => options.lessons ?? []),
  };
}

describe("playlist read handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns populated playlists with the read DTO", async () => {
    const repository = createRepository({
      playlists: [
        {
          id: playlistId,
          youtubePlaylistId: "PL123",
          title: "Curso de exemplo",
          createdAt: "2026-12-31T12:00:00.000Z",
          lessonCount: 2,
        },
      ],
    });
    const handlers = createPlaylistReadHandlers(() => repository);

    const response = await handlers.listPlaylists();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      playlists: [
        {
          id: playlistId,
          youtubePlaylistId: "PL123",
          title: "Curso de exemplo",
          channelTitle: null,
          lessonCount: 2,
          createdAt: "2026-12-31T12:00:00.000Z",
        },
      ],
    });
  });

  it("returns an empty list with 200", async () => {
    const repository = createRepository();
    const handlers = createPlaylistReadHandlers(() => repository);

    const response = await handlers.listPlaylists();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ playlists: [] });
  });

  it("rejects an invalid playlist UUID before creating a repository", async () => {
    const repository = createRepository();
    const getRepository = vi.fn(() => repository);
    const handlers = createPlaylistReadHandlers(getRepository);

    const response = await handlers.getPlaylistLessons("not-a-uuid");

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_PLAYLIST_ID",
    });
    expect(getRepository).not.toHaveBeenCalled();
  });

  it("returns 404 when the playlist does not exist", async () => {
    const repository = createRepository();
    const handlers = createPlaylistReadHandlers(() => repository);

    const response = await handlers.getPlaylistLessons(playlistId);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "PLAYLIST_NOT_FOUND",
    });
    expect(repository.listLessonsByPlaylistId).not.toHaveBeenCalled();
  });

  it("returns lessons in position order without reindexing gaps", async () => {
    const repository = createRepository({
      playlist: {
        id: playlistId,
        youtubePlaylistId: "PL123",
        title: "Curso de exemplo",
      },
      lessons: [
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
      ],
    });
    const handlers = createPlaylistReadHandlers(() => repository);

    const response = await handlers.getPlaylistLessons(playlistId);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      playlist: {
        id: playlistId,
        youtubePlaylistId: "PL123",
        title: "Curso de exemplo",
        channelTitle: null,
      },
      lessons: [
        {
          id: "00000000-0000-4000-8000-000000000002",
          youtubeVideoId: "video-1",
          title: "Aula 1",
          position: 0,
          durationSeconds: 642,
          status: "available",
        },
        {
          id: "00000000-0000-4000-8000-000000000003",
          youtubeVideoId: "video-3",
          title: "Aula 3",
          position: 2,
          durationSeconds: 900,
          status: "available",
        },
      ],
    });
  });

  it("masks Supabase failures in the 500 response", async () => {
    const repository = createRepository({
      listPlaylistsError: new Error("SUPABASE_SECRET_KEY=database-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createPlaylistReadHandlers(() => repository);

    const response = await handlers.listPlaylists();
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("database-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("database-secret");
  });
});
