export type LessonTimestampNote = {
  id: string;
  timestampSeconds: number | null;
  createdAt: string;
};

export function sortLessonNotes<T extends LessonTimestampNote>(
  notes: readonly T[],
): T[] {
  return [...notes].sort((left, right) => {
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

    return left.createdAt.localeCompare(right.createdAt);
  });
}

export function orderLessonNotes<T extends LessonTimestampNote>(
  notes: readonly T[],
): T[] {
  return sortLessonNotes(notes);
}

export function resolveActiveNoteId(
  notes: readonly LessonTimestampNote[],
  currentTimeSeconds: number,
  windowSeconds = 4,
): string | null {
  if (
    !Number.isFinite(currentTimeSeconds) ||
    !Number.isFinite(windowSeconds) ||
    windowSeconds < 0
  ) {
    return null;
  }

  const earliestTimestamp = currentTimeSeconds - windowSeconds;
  let activeNote: LessonTimestampNote | null = null;

  for (const note of notes) {
    const timestamp = note.timestampSeconds;
    if (
      timestamp === null ||
      timestamp < earliestTimestamp ||
      timestamp > currentTimeSeconds
    ) {
      continue;
    }

    if (activeNote === null) {
      activeNote = note;
      continue;
    }

    const activeTimestamp = activeNote.timestampSeconds;
    if (
      activeTimestamp === null ||
      timestamp > activeTimestamp ||
      (timestamp === activeTimestamp && note.createdAt > activeNote.createdAt)
    ) {
      activeNote = note;
    }
  }

  return activeNote?.id ?? null;
}

export function parseDeepLinkTimestamp(
  searchParams: Pick<URLSearchParams, "get">,
): number | null {
  const value = searchParams.get("t");
  if (value === null || !/^\d+$/.test(value)) {
    return null;
  }

  const timestamp = Number(value);
  return Number.isSafeInteger(timestamp) ? timestamp : null;
}

export function parseTimestampInput(value: string): number | null {
  const trimmed = value.trim();
  const bracketed = trimmed.startsWith("[") || trimmed.endsWith("]");
  if (bracketed && !(trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    return null;
  }

  const timestamp = bracketed ? trimmed.slice(1, -1) : trimmed;
  const parts = timestamp.split(":");
  if (
    (parts.length !== 2 && parts.length !== 3) ||
    parts.some((part) => !/^\d+$/.test(part))
  ) {
    return null;
  }

  const values = parts.map(Number);
  if (values.some((part) => !Number.isSafeInteger(part))) {
    return null;
  }

  const seconds = values.at(-1);
  const minutes = values.at(-2);
  if (seconds === undefined || minutes === undefined || seconds > 59) {
    return null;
  }

  if (parts.length === 2) {
    return minutes * 60 + seconds;
  }

  const hours = values[0];
  if (hours === undefined || minutes > 59) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

export function captureTimestampOnPause(
  currentTime: number,
  durationSeconds?: number,
): number {
  const flooredTime = Number.isFinite(currentTime)
    ? Math.max(0, Math.floor(currentTime))
    : 0;

  if (durationSeconds === undefined || !Number.isFinite(durationSeconds)) {
    return flooredTime;
  }

  const durationLimit = Math.max(0, Math.floor(durationSeconds));
  return Math.min(flooredTime, durationLimit);
}
