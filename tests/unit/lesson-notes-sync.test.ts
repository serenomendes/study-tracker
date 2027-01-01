import { describe, expect, it } from "vitest";
import {
  captureTimestampOnPause,
  orderLessonNotes,
  parseDeepLinkTimestamp,
  resolveActiveNoteId,
  type LessonTimestampNote,
} from "../../src/domain/notes/lesson-notes";

const notes: LessonTimestampNote[] = [
  {
    id: "late-null",
    timestampSeconds: null,
    createdAt: "2026-03-02T10:00:00.000Z",
  },
  {
    id: "timestamp-15-later",
    timestampSeconds: 15,
    createdAt: "2026-03-02T10:00:00.000Z",
  },
  {
    id: "timestamp-0",
    timestampSeconds: 0,
    createdAt: "2026-03-02T10:00:00.000Z",
  },
  {
    id: "timestamp-15-earlier",
    timestampSeconds: 15,
    createdAt: "2026-03-01T10:00:00.000Z",
  },
  {
    id: "early-null",
    timestampSeconds: null,
    createdAt: "2026-03-01T10:00:00.000Z",
  },
];

describe("lesson note timestamp helpers", () => {
  it("orders timestamps ascending, null timestamps last, then by creation time", () => {
    expect(orderLessonNotes(notes).map((note) => note.id)).toEqual([
      "timestamp-0",
      "timestamp-15-earlier",
      "timestamp-15-later",
      "early-null",
      "late-null",
    ]);
  });

  it("resolves the most recent eligible note and ignores notes without timestamps", () => {
    const activeNotes: LessonTimestampNote[] = [
      { id: "old", timestampSeconds: 8, createdAt: "2026-03-01T00:00:00Z" },
      { id: "near", timestampSeconds: 12, createdAt: "2026-03-01T00:00:00Z" },
      { id: "nearest", timestampSeconds: 14, createdAt: "2026-03-01T00:00:00Z" },
      { id: "future", timestampSeconds: 17, createdAt: "2026-03-01T00:00:00Z" },
      { id: "general", timestampSeconds: null, createdAt: "2026-03-02T00:00:00Z" },
    ];

    expect(resolveActiveNoteId(activeNotes, 16)).toBe("nearest");
    expect(resolveActiveNoteId(activeNotes, 13)).toBe("near");
    expect(resolveActiveNoteId(activeNotes, 22)).toBeNull();
  });

  it("parses only non-negative integer deep-link timestamps", () => {
    expect(parseDeepLinkTimestamp(new URLSearchParams("t=185"))).toBe(185);
    expect(parseDeepLinkTimestamp(new URLSearchParams("t=0"))).toBe(0);

    for (const value of ["", "-1", "1.5", "1e2", "abc", "9007199254740992"]) {
      expect(parseDeepLinkTimestamp(new URLSearchParams(`t=${value}`))).toBeNull();
    }

    expect(parseDeepLinkTimestamp(new URLSearchParams("other=185"))).toBeNull();
  });

  it("captures a floored timestamp clamped to zero and the lesson duration", () => {
    expect(captureTimestampOnPause(12.99)).toBe(12);
    expect(captureTimestampOnPause(-0.2)).toBe(0);
    expect(captureTimestampOnPause(88.7, 60)).toBe(60);
    expect(captureTimestampOnPause(30.9, 0)).toBe(0);
  });
});
