import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlaylistImportHandler } from "../../src/app/api/playlists/import/handler";
import {
  createYouTubePlaylistClient,
  YouTubeApiError,
} from "../../src/infra/youtube/youtube-playlist-client";

vi.mock("server-only", () => ({}));

type PlaylistRecord = {
  id: string;
  youtubePlaylistId: string;
  title: string;
};

type LessonRecord = {
  playlistId: string;
  youtubeVideoId: string;
  title: string;
  position: number;
  durationSeconds: number;
};

function createMemoryRepository(options?: {
  insertLessonsError?: Error;
  createPlaylistError?: Error;
  deletePlaylistError?: Error;
}) {
  const playlists = new Map<string, PlaylistRecord>();
  const lessons: LessonRecord[] = [];

  const repository = {
    findByYoutubePlaylistId: vi.fn(
      async (youtubePlaylistId: string) =>
        playlists.get(youtubePlaylistId) ?? null,
    ),
    createPlaylist: vi.fn(
      async (input: { youtubePlaylistId: string; title: string }) => {
        if (options?.createPlaylistError) {
          throw options.createPlaylistError;
        }

        if (playlists.has(input.youtubePlaylistId)) {
          throw Object.assign(new Error("duplicate playlist"), {
            code: "23505",
          });
        }

        const playlist = {
          id: `playlist-${playlists.size + 1}`,
          ...input,
        };
        playlists.set(playlist.youtubePlaylistId, playlist);
        return playlist;
      },
    ),
    insertLessons: vi.fn(
      async (playlistId: string, rows: Omit<LessonRecord, "playlistId">[]) => {
        if (options?.insertLessonsError) {
          throw options.insertLessonsError;
        }
        lessons.push(...rows.map((row) => ({ ...row, playlistId })));
      },
    ),
    deletePlaylist: vi.fn(async (playlistId: string) => {
      if (options?.deletePlaylistError) {
        throw options.deletePlaylistError;
      }

      const playlist = [...playlists.values()].find(
        ({ id }) => id === playlistId,
      );
      if (playlist) {
        playlists.delete(playlist.youtubePlaylistId);
        for (let index = lessons.length - 1; index >= 0; index -= 1) {
          if (lessons[index].playlistId === playlistId) {
            lessons.splice(index, 1);
          }
        }
      }
    }),
  };

  return { repository, playlists, lessons };
}

function mockYouTubeApi(options?: {
  failOnSecondPage?: boolean;
  emptyPlaylist?: boolean;
}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));

    if (url.pathname.endsWith("/playlists")) {
      return Response.json({
        items: [
          {
            id: "PL123",
            snippet: {
              title: "Curso de exemplo",
              channelTitle: "Canal de exemplo",
              thumbnails: {
                medium: { url: "https://img.youtube.com/playlist.jpg" },
              },
            },
          },
        ],
      });
    }

    if (url.pathname.endsWith("/playlistItems")) {
      if (url.searchParams.get("pageToken") === "page-2") {
        if (options?.failOnSecondPage) {
          return new Response("temporary failure", { status: 503 });
        }
        return Response.json({
          items: [
            {
              snippet: {
                position: 2,
                title: "Aula 3",
                resourceId: { videoId: "video-3" },
              },
            },
          ],
        });
      }

      return Response.json({
        ...(options?.emptyPlaylist
          ? {}
          : { nextPageToken: "page-2" }),
        items: options?.emptyPlaylist
          ? []
          : [
              {
                snippet: {
                  position: 0,
                  title: "Aula 1",
                  resourceId: { videoId: "video-1" },
                },
              },
              {
                snippet: {
                  position: 1,
                  title: "Private video",
                  resourceId: {},
                },
              },
            ],
      });
    }

    throw new Error(`Unexpected YouTube API request: ${url}`);
  });

  return {
    fetchMock,
    client: createYouTubePlaylistClient({
      apiKey: "test-youtube-key",
      fetchImpl: fetchMock,
    }),
  };
}

function createRequest(urlOrId = "PL123") {
  return new Request("http://localhost/api/playlists/import", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ urlOrId }),
  });
}

describe("POST /api/playlists/import", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a playlist and all paginated lessons on the first import", async () => {
    const { fetchMock, client } = mockYouTubeApi();
    const { repository, playlists, lessons } = createMemoryRepository();
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const response = await handler(createRequest());
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.playlist).toMatchObject({
      youtubePlaylistId: "PL123",
      title: "Curso de exemplo",
      channelTitle: "Canal de exemplo",
      thumbnailUrl: "https://img.youtube.com/playlist.jpg",
      totalLessons: 2,
    });
    expect(playlists.size).toBe(1);
    expect(lessons.map(({ youtubeVideoId, position }) => ({
      youtubeVideoId,
      position,
    }))).toEqual([
      { youtubeVideoId: "video-1", position: 0 },
      { youtubeVideoId: "video-3", position: 2 },
    ]);
    expect(fetchMock.mock.calls.filter(([input]) =>
      new URL(String(input)).pathname.endsWith("/playlistItems"),
    )).toHaveLength(2);
  });

  it("returns 409 for a duplicate import without inserting or overwriting records", async () => {
    const { client } = mockYouTubeApi();
    const { repository, playlists, lessons } = createMemoryRepository();
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const firstResponse = await handler(createRequest());
    expect(firstResponse.status).toBe(201);
    const existingPlaylist = [...playlists.values()][0];
    const existingLessons = structuredClone(lessons);

    const secondResponse = await handler(createRequest());
    const body = await secondResponse.json();

    expect(secondResponse.status).toBe(409);
    expect(body).toMatchObject({
      code: "ALREADY_EXISTS",
      playlistId: existingPlaylist.id,
    });
    expect(playlists.size).toBe(1);
    expect(lessons).toEqual(existingLessons);
    expect(repository.createPlaylist).toHaveBeenCalledTimes(1);
    expect(repository.insertLessons).toHaveBeenCalledTimes(1);
  });

  it("maps a Postgres unique-constraint race to 409 ALREADY_EXISTS", async () => {
    const { client } = mockYouTubeApi();
    const uniqueViolation = Object.assign(new Error("duplicate key"), {
      code: "23505",
    });
    const { repository, playlists, lessons } = createMemoryRepository({
      createPlaylistError: uniqueViolation,
    });
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const response = await handler(createRequest());
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.code).toBe("ALREADY_EXISTS");
    expect(playlists.size).toBe(0);
    expect(lessons).toHaveLength(0);
    expect(repository.insertLessons).not.toHaveBeenCalled();
  });

  it("removes the newly created playlist if inserting lessons fails", async () => {
    const { client } = mockYouTubeApi();
    const { repository, playlists, lessons } = createMemoryRepository({
      insertLessonsError: new Error("lessons insert failed"),
    });
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const response = await handler(createRequest());

    expect(response.status).toBe(500);
    expect(repository.deletePlaylist).toHaveBeenCalledWith("playlist-1");
    expect(playlists.size).toBe(0);
    expect(lessons).toHaveLength(0);
  });

  it("rejects invalid input without calling YouTube or Supabase", async () => {
    const { fetchMock, client } = mockYouTubeApi();
    const { repository } = createMemoryRepository();
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const response = await handler(createRequest("not a playlist"));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(repository.findByYoutubePlaylistId).not.toHaveBeenCalled();
    expect(repository.createPlaylist).not.toHaveBeenCalled();
  });

  it("returns 404 for a playlist with no public lessons and persists nothing", async () => {
    const { client } = mockYouTubeApi({ emptyPlaylist: true });
    const { repository, playlists, lessons } = createMemoryRepository();
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const response = await handler(createRequest());

    expect(response.status).toBe(404);
    expect(playlists.size).toBe(0);
    expect(lessons).toHaveLength(0);
    expect(repository.createPlaylist).not.toHaveBeenCalled();
  });

  it("does not write anything when a later YouTube page fails", async () => {
    const { client } = mockYouTubeApi({ failOnSecondPage: true });
    const { repository, playlists, lessons } = createMemoryRepository();
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const response = await handler(createRequest());
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body.code).toBe("YOUTUBE_UNAVAILABLE");
    expect(playlists.size).toBe(0);
    expect(lessons).toHaveLength(0);
    expect(repository.createPlaylist).not.toHaveBeenCalled();
    expect(repository.insertLessons).not.toHaveBeenCalled();
  });

  it.each([
    [403, "quotaExceeded", 429, "QUOTA_EXCEEDED"],
    [403, "dailyLimitExceeded", 429, "QUOTA_EXCEEDED"],
    [429, "rateLimitExceeded", 429, "RATE_LIMITED"],
    [403, "playlistItemsNotAccessible", 404, "NOT_FOUND"],
    [503, undefined, 502, "YOUTUBE_UNAVAILABLE"],
    [504, "timeout", 504, "UPSTREAM_TIMEOUT"],
    [403, "keyInvalid", 500, "INTERNAL_ERROR"],
  ])(
    "maps YouTube status %i reason %s to %i / %s",
    async (upstreamStatus, reason, expectedStatus, expectedCode) => {
      const { repository } = createMemoryRepository();
      const handler = createPlaylistImportHandler({
        youtube: {
          getPlaylist: async () => ({
            youtubePlaylistId: "PL123",
            title: "Curso",
            channelTitle: "Canal",
            thumbnailUrl: null,
          }),
          listPlaylistItems: async () => {
            throw new YouTubeApiError(
              "The YouTube API request failed.",
              upstreamStatus,
              reason,
            );
          },
        },
        repository,
      });

      const response = await handler(createRequest());
      const body = await response.json();

      expect(response.status).toBe(expectedStatus);
      expect(body.code).toBe(expectedCode);
      expect(repository.createPlaylist).not.toHaveBeenCalled();
    },
  );

  it("logs both lesson insertion and cleanup failures without logging error messages", async () => {
    const { client } = mockYouTubeApi();
    const { repository, playlists } = createMemoryRepository({
      insertLessonsError: new Error("SUPABASE_SECRET_KEY=insert-secret"),
      deletePlaylistError: new Error("SUPABASE_SECRET_KEY=cleanup-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createPlaylistImportHandler({
      youtube: client,
      repository,
    });

    const response = await handler(createRequest());
    const responseBody = await response.text();
    const serializedLogs = JSON.stringify(logError.mock.calls);

    expect(response.status).toBe(500);
    expect(responseBody).not.toContain("insert-secret");
    expect(responseBody).not.toContain("cleanup-secret");
    expect(serializedLogs).not.toContain("insert-secret");
    expect(serializedLogs).not.toContain("cleanup-secret");
    expect(serializedLogs).toContain("Playlist lesson insertion failed");
    expect(serializedLogs).toContain('"insertError":{"type":"Error"}');
    expect(serializedLogs).toContain('"cleanupError":{"type":"Error"}');
    expect(playlists.size).toBe(1);
  });

  it("does not include a secret-like fetch failure in logs or HTTP responses", async () => {
    const { repository } = createMemoryRepository();
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = createPlaylistImportHandler({
      youtube: {
        getPlaylist: async () => {
          throw new Error("YOUTUBE_API_KEY=fetch-secret");
        },
        listPlaylistItems: async () => [],
      },
      repository,
    });

    const response = await handler(createRequest());
    const responseBody = await response.text();

    expect(response.status).toBe(500);
    expect(responseBody).not.toContain("fetch-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("fetch-secret");
  });
});
