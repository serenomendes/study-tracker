import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlaylistNotesHandlers } from "../../src/app/api/notes/handlers";
import type {
  PlaylistNotesQuery,
  PlaylistNoteRecord,
} from "../../src/domain/notes/playlist-notes-query";

vi.mock("server-only", () => ({}));

const playlistId = "00000000-0000-4000-8000-000000000001";
const lessonId = "00000000-0000-4000-8000-000000000002";
const noteId = "00000000-0000-4000-8000-000000000010";

function makeNote(
  overrides: Partial<PlaylistNoteRecord> = {},
): PlaylistNoteRecord {
  return {
    id: noteId,
    lessonId,
    playlistId,
    lessonTitle: "Introdução",
    lessonPosition: 0,
    contentMd: "Anotação sobre o conteúdo.",
    timestampSeconds: 125,
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-03-01T10:00:00.000Z",
    internalLessonRowId: "internal-row",
    ...overrides,
  };
}

function cursorToken(value: {
  lessonPosition: number;
  timestampSeconds: number | null;
  createdAt: string;
  id: string;
}): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function request(params: Record<string, string> = {}): Request {
  const searchParams = new URLSearchParams({ playlistId, ...params });
  return new Request(`http://localhost/api/notes?${searchParams.toString()}`);
}

function createRepository(options: {
  playlistExists?: boolean;
  lessonBelongsToPlaylist?: boolean;
  items?: PlaylistNoteRecord[];
  totalCount?: number;
  nextCursor?: string | null;
  listError?: Error;
} = {}) {
  return {
    findPlaylistById: vi.fn(async () =>
      options.playlistExists === false ? null : { id: playlistId },
    ),
    findLessonInPlaylist: vi.fn(async () =>
      options.lessonBelongsToPlaylist === false
        ? null
        : { id: lessonId, playlistId },
    ),
    listByPlaylistId: vi.fn(async (_query: PlaylistNotesQuery) => {
      if (options.listError) {
        throw options.listError;
      }
      return {
        items: options.items ?? [],
        totalCount: options.totalCount ?? options.items?.length ?? 0,
        nextCursor: options.nextCursor ?? null,
      };
    }),
  };
}

describe("GET /api/notes handler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns playlist-scoped notes with a stable page cursor", async () => {
    const repository = createRepository({
      items: [makeNote()],
      totalCount: 7,
      nextCursor: "next-page",
    });
    const handlers = createPlaylistNotesHandlers(() => repository);

    const response = await handlers.getPlaylistNotes(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      playlistId,
      scope: "playlist",
      totalCount: 7,
      nextCursor: "next-page",
      items: [
        {
          id: noteId,
          lessonId,
          lessonTitle: "Introdução",
          lessonPosition: 0,
          contentMd: "Anotação sobre o conteúdo.",
          timestampSeconds: 125,
          createdAt: "2026-03-01T10:00:00.000Z",
          updatedAt: "2026-03-01T10:00:00.000Z",
          deepLinkUrl: `/lessons/${lessonId}?t=125`,
        },
      ],
    });
    expect(repository.listByPlaylistId).toHaveBeenCalledWith(
      expect.objectContaining({
        playlistId,
        lessonId: null,
        q: null,
        limit: 50,
        cursor: null,
      }),
    );
  });

  it("returns lesson scope after verifying the lesson belongs to the playlist", async () => {
    const repository = createRepository({ items: [makeNote()] });
    const handlers = createPlaylistNotesHandlers(() => repository);

    const response = await handlers.getPlaylistNotes(request({ lessonId }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ playlistId, scope: "lesson" });
    expect(repository.findLessonInPlaylist).toHaveBeenCalledWith(
      playlistId,
      lessonId,
    );
    expect(repository.listByPlaylistId).toHaveBeenCalledWith(
      expect.objectContaining({ playlistId, lessonId }),
    );
  });

  it("passes the trimmed search and decoded cursor to the repository", async () => {
    const cursor = {
      lessonPosition: 2,
      timestampSeconds: null,
      createdAt: "2026-03-01T10:00:00.000Z",
      id: noteId,
    };
    const repository = createRepository({
      items: [makeNote({ timestampSeconds: null })],
    });
    const handlers = createPlaylistNotesHandlers(() => repository);

    const response = await handlers.getPlaylistNotes(
      request({
        q: "  revisão  ",
        limit: "10",
        cursor: cursorToken(cursor),
      }),
    );

    expect(response.status).toBe(200);
    expect(repository.listByPlaylistId).toHaveBeenCalledWith({
      playlistId,
      lessonId: null,
      q: "revisão",
      limit: 10,
      cursor,
    });
  });

  it("returns an empty collection for a playlist with no notes", async () => {
    const repository = createRepository();
    const handlers = createPlaylistNotesHandlers(() => repository);

    const response = await handlers.getPlaylistNotes(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      playlistId,
      scope: "playlist",
      totalCount: 0,
      nextCursor: null,
      items: [],
    });
  });

  it.each([
    ["missing playlistId", new URLSearchParams()],
    ["invalid playlistId", new URLSearchParams({ playlistId: "bad-id" })],
    [
      "invalid lessonId",
      new URLSearchParams({ playlistId, lessonId: "bad-id" }),
    ],
    ["long q", new URLSearchParams({ playlistId, q: "q".repeat(121) })],
    ["invalid limit", new URLSearchParams({ playlistId, limit: "0" })],
    [
      "invalid cursor",
      new URLSearchParams({ playlistId, cursor: "malformed" }),
    ],
  ])("returns 400 for %s before repository access", async (_label, params) => {
    const repository = createRepository();
    const getRepository = vi.fn(() => repository);
    const handlers = createPlaylistNotesHandlers(getRepository);

    const response = await handlers.getPlaylistNotes(
      new Request(`http://localhost/api/notes?${params.toString()}`),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_NOTES_QUERY",
    });
    expect(getRepository).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing playlist and a lesson outside its scope", async () => {
    const missingPlaylistHandlers = createPlaylistNotesHandlers(() =>
      createRepository({ playlistExists: false }),
    );
    const missingPlaylist = await missingPlaylistHandlers.getPlaylistNotes(
      request(),
    );

    const outOfScopeRepository = createRepository({
      lessonBelongsToPlaylist: false,
    });
    const outOfScopeHandlers = createPlaylistNotesHandlers(
      () => outOfScopeRepository,
    );
    const outOfScope = await outOfScopeHandlers.getPlaylistNotes(
      request({ lessonId }),
    );

    expect(missingPlaylist.status).toBe(404);
    expect(outOfScope.status).toBe(404);
    await expect(outOfScope.json()).resolves.toEqual({
      code: "PLAYLIST_NOT_FOUND",
    });
    expect(outOfScopeRepository.listByPlaylistId).not.toHaveBeenCalled();
  });

  it("masks internal failures without returning SQL or secret details", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = createRepository({
      listError: new Error("SQL failed; SUPABASE_SECRET_KEY=private"),
    });
    const handlers = createPlaylistNotesHandlers(() => repository);

    const response = await handlers.getPlaylistNotes(request());
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("private");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("private");
  });
});
