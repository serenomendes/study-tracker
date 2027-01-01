import { describe, expect, it } from "vitest";
import {
  buildTodayQueue,
  calculateWeeklyGoalProgress,
  isLessonReviewDue,
  resolveActivePlaylistId,
  type StudySessionForGoal,
  type TodayQueueLesson,
  type WeeklyStudyGoal,
} from "../../src/domain/today/today-queue";

const now = new Date("2026-12-31T12:00:00.000Z");
const activePlaylistId = "00000000-0000-4000-8000-000000000001";
const REVIEW_INTERVAL_DAYS_FOR_TEST: Record<number, number | null> = {
  1: null,
  3: 1,
  7: 3,
  14: 7,
  30: 14,
};

function lesson(
  overrides: Partial<TodayQueueLesson> = {},
): TodayQueueLesson {
  return {
    lessonId: "00000000-0000-4000-8000-000000000010",
    playlistId: activePlaylistId,
    title: "Aula de exemplo",
    position: 0,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    progressStatus: "pending",
    lastPositionSeconds: 0,
    lastSessionAt: null,
    completedAt: null,
    lastReviewedAt: null,
    ...overrides,
  };
}

describe("today queue domain", () => {
  it("prioritizes resumes, then due reviews, then pending lessons in the active track", () => {
    const items = buildTodayQueue(
      [
        lesson({
          lessonId: "resume-recent",
          progressStatus: "in_progress",
          lastSessionAt: "2026-12-30T10:00:00.000Z",
        }),
        lesson({
          lessonId: "pending-later",
          position: 4,
        }),
        lesson({
          lessonId: "review",
          progressStatus: "completed",
          completedAt: "2026-12-30T12:00:00.000Z",
        }),
        lesson({
          lessonId: "resume-oldest",
          progressStatus: "in_progress",
          lastSessionAt: "2026-12-28T10:00:00.000Z",
        }),
        lesson({
          lessonId: "pending-other-track",
          playlistId: "inactive-playlist",
          position: 0,
        }),
        lesson({
          lessonId: "pending-first",
          position: 1,
        }),
        lesson({
          lessonId: "completed-not-due",
          progressStatus: "completed",
          completedAt: "2026-12-31T11:30:00.000Z",
        }),
      ],
      { activePlaylistId, now },
    );

    expect(items.map((item) => [item.lessonId, item.reason])).toEqual([
      ["resume-oldest", "resume"],
      ["resume-recent", "resume"],
      ["review", "review_due"],
      ["pending-first", "next_pending"],
      ["pending-later", "next_pending"],
    ]);
    expect(items[3]?.deepLinkUrl).toBe("/lessons/pending-first?t=0");
  });

  it("uses an explicitly requested playlist only when it exists", () => {
    const activePlaylist = resolveActivePlaylistId({
      requestedPlaylistId: "playlist-requested",
      availablePlaylistIds: ["playlist-requested", "playlist-other"],
      lessons: [],
      sessions: [],
    });

    expect(activePlaylist).toBe("playlist-requested");
  });

  it("infers the active playlist from the latest session, breaking ties by lesson update", () => {
    const activePlaylist = resolveActivePlaylistId({
      requestedPlaylistId: "playlist-that-does-not-exist",
      availablePlaylistIds: ["playlist-a", "playlist-b"],
      lessons: [
        lesson({
          lessonId: "lesson-a",
          playlistId: "playlist-a",
          updatedAt: "2026-12-30T10:30:00.000Z",
        }),
        lesson({
          lessonId: "lesson-b",
          playlistId: "playlist-b",
          updatedAt: "2026-12-30T11:30:00.000Z",
        }),
      ],
      sessions: [
        {
          lessonId: "lesson-a",
          startedAt: "2026-12-30T11:00:00.000Z",
          durationSeconds: 900,
        },
        {
          lessonId: "lesson-b",
          startedAt: "2026-12-30T11:00:00.000Z",
          durationSeconds: 600,
        },
      ],
    });

    expect(activePlaylist).toBe("playlist-b");
  });

  it("does not restrict pending lessons when there is no active playlist or session", () => {
    const activePlaylist = resolveActivePlaylistId({
      requestedPlaylistId: null,
      availablePlaylistIds: ["playlist-a", "playlist-b"],
      lessons: [
        lesson({ lessonId: "lesson-a", playlistId: "playlist-a" }),
        lesson({ lessonId: "lesson-b", playlistId: "playlist-b" }),
      ],
      sessions: [],
    });
    const items = buildTodayQueue(
      [
        lesson({
          lessonId: "pending-position-2",
          playlistId: "playlist-b",
          position: 2,
          createdAt: "2026-12-02T10:00:00.000Z",
        }),
        lesson({
          lessonId: "pending-position-1-newer",
          playlistId: "playlist-a",
          position: 1,
          createdAt: "2026-12-03T10:00:00.000Z",
        }),
        lesson({
          lessonId: "pending-position-1-older",
          playlistId: "playlist-b",
          position: 1,
          createdAt: "2026-12-01T10:00:00.000Z",
        }),
      ],
      { activePlaylistId: activePlaylist, now },
    );

    expect(activePlaylist).toBeNull();
    expect(items.map((item) => item.lessonId)).toEqual([
      "pending-position-1-older",
      "pending-position-1-newer",
      "pending-position-2",
    ]);
  });

  it("uses the most recently updated lesson playlist when there is no session activity", () => {
    const activePlaylist = resolveActivePlaylistId({
      requestedPlaylistId: null,
      availablePlaylistIds: ["playlist-a", "playlist-b"],
      lessons: [
        lesson({
          lessonId: "lesson-a",
          playlistId: "playlist-a",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-20T10:00:00.000Z",
        }),
        lesson({
          lessonId: "lesson-b",
          playlistId: "playlist-b",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-21T10:00:00.000Z",
        }),
      ],
      sessions: [],
    });

    expect(activePlaylist).toBe("playlist-b");
  });

  it.each([1, 3, 7, 14, 30])(
    "marks a completed lesson due at the %i-day review interval",
    (days) => {
      const completedAt = new Date("2026-01-01T12:00:00.000Z");
      const dueAt = new Date(
        completedAt.getTime() + days * 24 * 60 * 60 * 1000,
      );
      const previousIntervalDays =
        REVIEW_INTERVAL_DAYS_FOR_TEST[days] ?? null;
      const lastReviewedAt =
        previousIntervalDays === null
          ? null
          : new Date(
              completedAt.getTime() +
                previousIntervalDays * 24 * 60 * 60 * 1000,
            ).toISOString();

      expect(
        isLessonReviewDue(
          lesson({
            progressStatus: "completed",
            completedAt: completedAt.toISOString(),
            lastReviewedAt,
          }),
          dueAt,
        ),
      ).toBe(true);
      expect(
        isLessonReviewDue(
          lesson({
            progressStatus: "completed",
            completedAt: completedAt.toISOString(),
            lastReviewedAt,
          }),
          new Date(dueAt.getTime() - 1),
        ),
      ).toBe(false);
    },
  );

  it("uses the last review to find the next overdue deterministic interval", () => {
    expect(
      isLessonReviewDue(
        lesson({
          progressStatus: "completed",
          completedAt: "2026-12-27T12:00:00.000Z",
          lastReviewedAt: "2026-12-28T12:00:00.000Z",
        }),
        now,
      ),
    ).toBe(true);

    expect(
      isLessonReviewDue(
        lesson({
          progressStatus: "completed",
          completedAt: "2026-11-30T12:00:00.000Z",
          lastReviewedAt: "2026-12-30T12:00:00.000Z",
        }),
        now,
      ),
    ).toBe(false);
  });

  it("creates a resume deep link with the saved last position", () => {
    const [item] = buildTodayQueue(
      [
        lesson({
          lessonId: "resume-at-position",
          progressStatus: "in_progress",
          lastPositionSeconds: 185,
          lastSessionAt: "2026-12-30T10:00:00.000Z",
        }),
      ],
      { activePlaylistId: null, now },
    );

    expect(item).toMatchObject({
      lessonId: "resume-at-position",
      playlistId: activePlaylistId,
      title: "Aula de exemplo",
      progressStatus: "in_progress",
      lastPositionSeconds: 185,
      reason: "resume",
      deepLinkUrl: "/lessons/resume-at-position?t=185",
    });
  });

  it("aggregates study minutes against daily and weekly targets in UTC", () => {
    const sessions: StudySessionForGoal[] = [
      { startedAt: "2026-12-31T08:00:00.000Z", durationSeconds: 600 },
      { startedAt: "2026-12-30T08:00:00.000Z", durationSeconds: 900 },
      { startedAt: "2026-12-27T08:00:00.000Z", durationSeconds: 1200 },
      { startedAt: "2026-12-31T13:00:00.000Z", durationSeconds: 300 },
    ];
    const goal: WeeklyStudyGoal = {
      dailyTargetMinutes: 25,
      weeklyTargetMinutes: 60,
    };

    expect(calculateWeeklyGoalProgress(sessions, goal, now)).toEqual({
      dailyTargetMinutes: 25,
      weeklyTargetMinutes: 60,
      todayMinutes: 10,
      weekMinutes: 25,
    });
  });
});
