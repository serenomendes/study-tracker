export type PlaylistNotesCursor = {
  lessonPosition: number;
  timestampSeconds: number | null;
  createdAt: string;
  id: string;
};

export type PlaylistNotesQuery = {
  playlistId: string;
  lessonId: string | null;
  q: string | null;
  limit: number;
  cursor: PlaylistNotesCursor | null;
};

export type PlaylistNoteRecord = {
  id: string;
  playlistId: string;
  lessonId: string;
  lessonTitle: string;
  lessonPosition: number;
  contentMd: string;
  timestampSeconds: number | null;
  createdAt: string;
  updatedAt: string;
  internalLessonRowId?: string;
};

export type PlaylistNoteDto = {
  id: string;
  lessonId: string;
  lessonTitle: string;
  lessonPosition: number;
  contentMd: string;
  timestampSeconds: number | null;
  createdAt: string;
  updatedAt: string;
  deepLinkUrl: string;
};

export type ListPlaylistNotesResponseDto = {
  playlistId: string;
  scope: "playlist" | "lesson";
  totalCount: number;
  nextCursor: string | null;
  items: PlaylistNoteDto[];
};

export type PlaylistNotesPage = {
  items: PlaylistNoteRecord[];
  totalCount: number;
  nextCursor: string | null;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function isValidTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    Number.isFinite(Date.parse(value))
  );
}

function compareStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  return left > right ? 1 : 0;
}

function parseCursor(value: string): PlaylistNotesCursor | null {
  if (value.length === 0 || value.length > 512 || !/^[\w-]+$/.test(value)) {
    return null;
  }

  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/")
      + "=".repeat((4 - (value.length % 4)) % 4);
    const parsed: unknown = JSON.parse(atob(padded));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }

    const cursor = parsed as Record<string, unknown>;
    if (
      !isNonNegativeInteger(cursor.lessonPosition) ||
      (cursor.timestampSeconds !== null &&
        !isNonNegativeInteger(cursor.timestampSeconds)) ||
      !isValidTimestamp(cursor.createdAt) ||
      typeof cursor.id !== "string" ||
      !uuidPattern.test(cursor.id)
    ) {
      return null;
    }

    return {
      lessonPosition: cursor.lessonPosition,
      timestampSeconds: cursor.timestampSeconds,
      createdAt: cursor.createdAt,
      id: cursor.id,
    };
  } catch {
    return null;
  }
}

function getSingleParam(
  searchParams: URLSearchParams,
  name: string,
): string | null | undefined {
  const values = searchParams.getAll(name);
  if (values.length > 1) {
    return undefined;
  }
  return values[0] ?? null;
}

export function parsePlaylistNotesQuery(
  searchParams: URLSearchParams,
): PlaylistNotesQuery | null {
  const playlistId = getSingleParam(searchParams, "playlistId");
  const lessonId = getSingleParam(searchParams, "lessonId");
  const rawQuery = getSingleParam(searchParams, "q");
  const rawLimit = getSingleParam(searchParams, "limit");
  const rawCursor = getSingleParam(searchParams, "cursor");

  if (
    playlistId === null ||
    playlistId === undefined ||
    !uuidPattern.test(playlistId) ||
    lessonId === undefined ||
    (lessonId !== null && !uuidPattern.test(lessonId)) ||
    rawQuery === undefined ||
    rawLimit === undefined ||
    rawCursor === undefined
  ) {
    return null;
  }

  const q = rawQuery?.trim() ?? "";
  if (q.length > 120) {
    return null;
  }

  let limit = 50;
  if (rawLimit !== null) {
    if (!/^\d+$/.test(rawLimit)) {
      return null;
    }
    limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return null;
    }
  }

  let cursor: PlaylistNotesCursor | null = null;
  if (rawCursor !== null && rawCursor.length > 0) {
    cursor = parseCursor(rawCursor);
    if (!cursor) {
      return null;
    }
  }

  return {
    playlistId,
    lessonId,
    q: q || null,
    limit,
    cursor,
  };
}

export function sortPlaylistNotes(
  notes: readonly PlaylistNoteRecord[],
): PlaylistNoteRecord[] {
  return [...notes].sort((left, right) => {
    if (left.lessonPosition !== right.lessonPosition) {
      return left.lessonPosition - right.lessonPosition;
    }
    if (left.timestampSeconds === null && right.timestampSeconds !== null) {
      return 1;
    }
    if (left.timestampSeconds !== null && right.timestampSeconds === null) {
      return -1;
    }
    if (
      left.timestampSeconds !== null &&
      right.timestampSeconds !== null &&
      left.timestampSeconds !== right.timestampSeconds
    ) {
      return left.timestampSeconds - right.timestampSeconds;
    }
    return compareStrings(left.createdAt, right.createdAt) ||
      compareStrings(left.id, right.id);
  });
}

export function mapPlaylistNoteToDto(
  note: PlaylistNoteRecord,
): PlaylistNoteDto {
  const lessonPath = `/lessons/${encodeURIComponent(note.lessonId)}`;
  return {
    id: note.id,
    lessonId: note.lessonId,
    lessonTitle: note.lessonTitle,
    lessonPosition: note.lessonPosition,
    contentMd: note.contentMd,
    timestampSeconds: note.timestampSeconds,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    deepLinkUrl:
      note.timestampSeconds !== null && note.timestampSeconds > 0
        ? `${lessonPath}?t=${note.timestampSeconds}`
        : lessonPath,
  };
}

export function encodePlaylistNotesCursor(
  note: PlaylistNoteRecord,
): string {
  const value: PlaylistNotesCursor = {
    lessonPosition: note.lessonPosition,
    timestampSeconds: note.timestampSeconds,
    createdAt: note.createdAt,
    id: note.id,
  };
  return btoa(JSON.stringify(value))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function compareNoteToCursor(
  note: PlaylistNoteRecord,
  cursor: PlaylistNotesCursor,
): number {
  if (note.lessonPosition !== cursor.lessonPosition) {
    return note.lessonPosition - cursor.lessonPosition;
  }
  if (note.timestampSeconds === null && cursor.timestampSeconds !== null) {
    return 1;
  }
  if (note.timestampSeconds !== null && cursor.timestampSeconds === null) {
    return -1;
  }
  if (
    note.timestampSeconds !== null &&
    cursor.timestampSeconds !== null &&
    note.timestampSeconds !== cursor.timestampSeconds
  ) {
    return note.timestampSeconds - cursor.timestampSeconds;
  }
  return compareStrings(note.createdAt, cursor.createdAt) ||
    compareStrings(note.id, cursor.id);
}

export function paginatePlaylistNotes(
  notes: readonly PlaylistNoteRecord[],
  query: Pick<PlaylistNotesQuery, "limit" | "cursor">,
): PlaylistNotesPage {
  const sortedNotes = sortPlaylistNotes(notes);
  const cursor = query.cursor;
  const afterCursor = cursor
    ? sortedNotes.filter((note) => compareNoteToCursor(note, cursor) > 0)
    : sortedNotes;
  const items = afterCursor.slice(0, query.limit);
  const hasMore = afterCursor.length > items.length;
  const lastItem = items.at(-1);

  return {
    items,
    totalCount: sortedNotes.length,
    nextCursor: hasMore && lastItem ? encodePlaylistNotesCursor(lastItem) : null,
  };
}
