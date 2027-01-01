export type TodayQueueReason = "resume" | "review_due" | "next_pending";
export type TodayQueueProgressStatus = "pending" | "in_progress" | "completed";

export type TodayQueueLesson = {
  lessonId: string;
  playlistId: string;
  title: string;
  position: number;
  createdAt: string;
  updatedAt: string;
  progressStatus: TodayQueueProgressStatus;
  lastPositionSeconds: number;
  lastSessionAt: string | null;
  completedAt: string | null;
  lastReviewedAt: string | null;
};

export type StudySessionForGoal = {
  lessonId?: string | null;
  startedAt: string;
  durationSeconds: number;
};

export type WeeklyStudyGoal = {
  dailyTargetMinutes: number;
  weeklyTargetMinutes: number;
};

export type WeeklyGoalProgress = WeeklyStudyGoal & {
  todayMinutes: number;
  weekMinutes: number;
};

export type TodayQueueItem = Pick<
  TodayQueueLesson,
  | "lessonId"
  | "playlistId"
  | "title"
  | "progressStatus"
  | "lastPositionSeconds"
> & {
  reason: TodayQueueReason;
  deepLinkUrl: string;
};

type ActivePlaylistResolutionInput = {
  requestedPlaylistId: string | null;
  availablePlaylistIds: readonly string[];
  lessons: readonly TodayQueueLesson[];
  sessions: readonly StudySessionForGoal[];
};

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

function timestamp(value: string | null): number | null {
  if (value === null) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareCreationOrder(
  left: TodayQueueLesson,
  right: TodayQueueLesson,
): number {
  return (
    left.position - right.position ||
    (timestamp(left.createdAt) ?? 0) - (timestamp(right.createdAt) ?? 0) ||
    left.lessonId.localeCompare(right.lessonId)
  );
}

function toQueueItem(
  lesson: TodayQueueLesson,
  reason: TodayQueueReason,
): TodayQueueItem {
  const path = `/lessons/${encodeURIComponent(lesson.lessonId)}`;
  return {
    lessonId: lesson.lessonId,
    playlistId: lesson.playlistId,
    title: lesson.title,
    progressStatus: lesson.progressStatus,
    lastPositionSeconds: lesson.lastPositionSeconds,
    reason,
    deepLinkUrl: `${path}?t=${lesson.lastPositionSeconds}`,
  };
}

export function isLessonReviewDue(
  lesson: Pick<
    TodayQueueLesson,
    "progressStatus" | "completedAt" | "lastReviewedAt"
  >,
  now: Date = new Date(),
): boolean {
  if (lesson.progressStatus !== "completed" || !Number.isFinite(now.getTime())) {
    return false;
  }

  const completedAt = timestamp(lesson.completedAt);
  if (completedAt === null) {
    return false;
  }
  const lastReviewedAt = timestamp(lesson.lastReviewedAt);

  return REVIEW_INTERVAL_DAYS.some((days) => {
    const dueAt = completedAt + days * DAY_IN_MILLISECONDS;
    return dueAt <= now.getTime() && (lastReviewedAt === null || lastReviewedAt < dueAt);
  });
}

export function resolveActivePlaylistId({
  requestedPlaylistId,
  availablePlaylistIds,
  lessons,
  sessions,
}: ActivePlaylistResolutionInput): string | null {
  const availableIds = new Set(availablePlaylistIds);
  if (requestedPlaylistId && availableIds.has(requestedPlaylistId)) {
    return requestedPlaylistId;
  }

  const lessonsById = new Map(lessons.map((lesson) => [lesson.lessonId, lesson]));
  const activity = sessions.flatMap((session) => {
    if (!session.lessonId || timestamp(session.startedAt) === null) {
      return [];
    }
    const lesson = lessonsById.get(session.lessonId);
    if (!lesson || !availableIds.has(lesson.playlistId)) {
      return [];
    }
    return [{ lesson, startedAt: timestamp(session.startedAt) ?? 0 }];
  });

  activity.sort(
    (left, right) =>
      right.startedAt - left.startedAt ||
      (timestamp(right.lesson.updatedAt) ?? 0) -
        (timestamp(left.lesson.updatedAt) ?? 0) ||
      left.lesson.playlistId.localeCompare(right.lesson.playlistId),
  );
  const lastSessionActivity = activity[0]?.lesson.playlistId;
  if (lastSessionActivity) {
    return lastSessionActivity;
  }

  const recentlyUpdatedLessons = lessons
    .filter((lesson) => {
      const createdAt = timestamp(lesson.createdAt);
      const updatedAt = timestamp(lesson.updatedAt);
      return (
        availableIds.has(lesson.playlistId) &&
        createdAt !== null &&
        updatedAt !== null &&
        updatedAt > createdAt
      );
    })
    .sort(
      (left, right) =>
        (timestamp(right.updatedAt) ?? 0) -
          (timestamp(left.updatedAt) ?? 0) ||
        right.lessonId.localeCompare(left.lessonId),
    );
  return recentlyUpdatedLessons[0]?.playlistId ?? null;
}

export function buildTodayQueue(
  lessons: readonly TodayQueueLesson[],
  options: { activePlaylistId: string | null; now?: Date },
): TodayQueueItem[] {
  const now = options.now ?? new Date();
  const resumes = lessons
    .filter((lesson) => lesson.progressStatus === "in_progress")
    .sort((left, right) => {
      const leftLastSession = timestamp(left.lastSessionAt) ?? Number.NEGATIVE_INFINITY;
      const rightLastSession = timestamp(right.lastSessionAt) ?? Number.NEGATIVE_INFINITY;
      return (
        leftLastSession - rightLastSession ||
        compareCreationOrder(left, right)
      );
    });
  const reviews = lessons
    .filter((lesson) => isLessonReviewDue(lesson, now))
    .sort(
      (left, right) =>
        (timestamp(left.completedAt) ?? 0) -
          (timestamp(right.completedAt) ?? 0) ||
        compareCreationOrder(left, right),
    );
  const pending = lessons
    .filter(
      (lesson) =>
        lesson.progressStatus === "pending" &&
        (options.activePlaylistId === null ||
          lesson.playlistId === options.activePlaylistId),
    )
    .sort(compareCreationOrder);

  return [
    ...resumes.map((lesson) => toQueueItem(lesson, "resume")),
    ...reviews.map((lesson) => toQueueItem(lesson, "review_due")),
    ...pending.map((lesson) => toQueueItem(lesson, "next_pending")),
  ];
}

export function calculateWeeklyGoalProgress(
  sessions: readonly StudySessionForGoal[],
  goal: WeeklyStudyGoal,
  now: Date = new Date(),
): WeeklyGoalProgress {
  if (
    !Number.isSafeInteger(goal.dailyTargetMinutes) ||
    goal.dailyTargetMinutes <= 0 ||
    !Number.isSafeInteger(goal.weeklyTargetMinutes) ||
    goal.weeklyTargetMinutes <= 0
  ) {
    throw new RangeError("Weekly goal targets must be positive integers.");
  }
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("The goal aggregation date is invalid.");
  }

  const todayStart = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const weekStart = todayStart - daysSinceMonday * DAY_IN_MILLISECONDS;

  const totals = sessions.reduce(
    (result, session) => {
      if (
        !Number.isSafeInteger(session.durationSeconds) ||
        session.durationSeconds < 0
      ) {
        return result;
      }
      const startedAt = timestamp(session.startedAt);
      if (startedAt === null || startedAt > now.getTime()) {
        return result;
      }
      if (startedAt >= weekStart) {
        result.weekSeconds += session.durationSeconds;
      }
      if (startedAt >= todayStart) {
        result.todaySeconds += session.durationSeconds;
      }
      return result;
    },
    { todaySeconds: 0, weekSeconds: 0 },
  );

  return {
    ...goal,
    todayMinutes: Math.floor(totals.todaySeconds / 60),
    weekMinutes: Math.floor(totals.weekSeconds / 60),
  };
}
