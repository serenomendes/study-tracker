export type LessonProgressStatus = "pending" | "in_progress" | "completed";

export type LessonProgress = {
  id: string;
  status: LessonProgressStatus;
  lastPositionSeconds: number;
  durationSeconds: number | null;
  completedAt: string | null;
};

export type LessonProgressUpdate = {
  status?: LessonProgressStatus;
  lastPositionSeconds?: number;
};

export function normalizeLastPositionSeconds(
  value: number,
  durationSeconds?: number | null,
): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("lastPositionSeconds must be a non-negative integer.");
  }
  if (
    durationSeconds !== undefined &&
    durationSeconds !== null &&
    (!Number.isSafeInteger(durationSeconds) || durationSeconds < 0)
  ) {
    throw new RangeError("durationSeconds must be a non-negative integer.");
  }

  return durationSeconds === undefined || durationSeconds === null
    ? value
    : Math.min(value, durationSeconds);
}

export function transitionLessonProgress(
  current: LessonProgress,
  update: LessonProgressUpdate,
  now: Date = new Date(),
): LessonProgress {
  const lastPositionSeconds =
    update.lastPositionSeconds === undefined
      ? current.lastPositionSeconds
      : normalizeLastPositionSeconds(
          update.lastPositionSeconds,
          current.durationSeconds,
        );

  let status = update.status ?? current.status;
  if (
    current.status === "pending" &&
    update.lastPositionSeconds !== undefined &&
    update.lastPositionSeconds > 0 &&
    update.status !== "completed"
  ) {
    status = "in_progress";
  }

  const completedAt =
    status === "completed"
      ? current.status === "completed" && current.completedAt !== null
        ? current.completedAt
        : now.toISOString()
      : null;

  return {
    ...current,
    status,
    lastPositionSeconds,
    completedAt,
  };
}

export function isValidStudySessionDuration(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
