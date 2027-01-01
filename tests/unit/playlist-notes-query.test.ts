import { describe, expect, it } from "vitest";
import {
  mapPlaylistNoteToDto,
  parsePlaylistNotesQuery,
  sortPlaylistNotes,
  type ListPlaylistNotesResponseDto,
  type PlaylistNoteDto,
  type PlaylistNoteRecord,
} from "../../src/domain/notes/playlist-notes-query";

const playlistId = "00000000-0000-4000-8000-000000000001";
const lessonId = "00000000-0000-4000-8000-000000000002";
const otherLessonId = "00000000-0000-4000-8000-000000000003";

function query(params: Record<string, string> = {}): URLSearchParams {
  const searchParams = new URLSearchParams({ playlistId, ...params });
  return searchParams;
}

function cursorToken(value: {
  lessonPosition: number;
  timestampSeconds: number | null;
  createdAt: string;
  id: string;
}): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function makeNote(
  overrides: Partial<PlaylistNoteRecord> = {},
): PlaylistNoteRecord {
  return {
    id: "00000000-0000-4000-8000-000000000010",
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

describe("playlist notes query domain", () => {
  it("requires a valid playlist UUID", () => {
    expect(parsePlaylistNotesQuery(new URLSearchParams())).toBeNull();
    expect(
      parsePlaylistNotesQuery(
        new URLSearchParams({ playlistId: "not-a-uuid" }),
      ),
    ).toBeNull();
    expect(parsePlaylistNotesQuery(query())?.playlistId).toBe(playlistId);
  });

  it("validates optional lesson UUID and trims q up to 120 characters", () => {
    expect(parsePlaylistNotesQuery(query({ lessonId: "bad-id" }))).toBeNull();

    const parsed = parsePlaylistNotesQuery(
      query({
        lessonId,
        q: `  ${"a".repeat(120)}  `,
      }),
    );
    expect(parsed).toMatchObject({
      lessonId,
      q: "a".repeat(120),
    });
    expect(parsePlaylistNotesQuery(query({ q: "a".repeat(121) }))).toBeNull();
    expect(parsePlaylistNotesQuery(query({ q: "   " }))?.q).toBeNull();
  });

  it("defaults limit to 50 and accepts the inclusive 1..100 bounds", () => {
    expect(parsePlaylistNotesQuery(query())?.limit).toBe(50);
    expect(parsePlaylistNotesQuery(query({ limit: "1" }))?.limit).toBe(1);
    expect(parsePlaylistNotesQuery(query({ limit: "100" }))?.limit).toBe(100);

    for (const limit of ["0", "101", "-1", "1.5", "abc"]) {
      expect(parsePlaylistNotesQuery(query({ limit }))).toBeNull();
    }
  });

  it("decodes a stable cursor tuple and rejects malformed cursor values", () => {
    const tuple = {
      lessonPosition: 3,
      timestampSeconds: null,
      createdAt: "2026-03-01T10:00:00.000Z",
      id: "00000000-0000-4000-8000-000000000010",
    };

    expect(
      parsePlaylistNotesQuery(
        query({ cursor: cursorToken(tuple) }),
      )?.cursor,
    ).toEqual(tuple);
    expect(parsePlaylistNotesQuery(query({ cursor: "not-a-cursor" }))).toBeNull();
  });

  it("orders by lesson position, timestamp nulls last, then creation time", () => {
    const notes = [
      makeNote({
        id: "later-position",
        lessonPosition: 5,
        timestampSeconds: 1,
      }),
      makeNote({
        id: "null-timestamp",
        lessonPosition: 2,
        timestampSeconds: null,
      }),
      makeNote({
        id: "same-time-newer",
        lessonPosition: 2,
        timestampSeconds: 60,
        createdAt: "2026-03-01T10:02:00.000Z",
      }),
      makeNote({
        id: "earlier-position",
        lessonPosition: 1,
        timestampSeconds: null,
      }),
      makeNote({
        id: "same-time-older",
        lessonPosition: 2,
        timestampSeconds: 60,
        createdAt: "2026-03-01T10:01:00.000Z",
      }),
    ];

    expect(sortPlaylistNotes(notes).map((note) => note.id)).toEqual([
      "earlier-position",
      "same-time-older",
      "same-time-newer",
      "null-timestamp",
      "later-position",
    ]);
    expect(notes[0]?.id).toBe("later-position");
  });

  it("maps joined rows to the public DTO and builds timestamp deep links", () => {
    const timestamped = mapPlaylistNoteToDto(makeNote());
    const general = mapPlaylistNoteToDto(
      makeNote({
        id: "00000000-0000-4000-8000-000000000011",
        lessonId: otherLessonId,
        timestampSeconds: 0,
      }),
    );

    expect(timestamped).toEqual({
      id: "00000000-0000-4000-8000-000000000010",
      lessonId,
      lessonTitle: "Introdução",
      lessonPosition: 0,
      contentMd: "Anotação sobre o conteúdo.",
      timestampSeconds: 125,
      createdAt: "2026-03-01T10:00:00.000Z",
      updatedAt: "2026-03-01T10:00:00.000Z",
      deepLinkUrl: `/lessons/${lessonId}?t=125`,
    } satisfies PlaylistNoteDto);
    expect(general.deepLinkUrl).toBe(`/lessons/${otherLessonId}`);
    expect(general).not.toHaveProperty("internalLessonRowId");

    const response: ListPlaylistNotesResponseDto = {
      playlistId,
      scope: "playlist",
      totalCount: 2,
      nextCursor: null,
      items: [timestamped, general],
    };
    expect(response.items).toHaveLength(2);
  });
});
