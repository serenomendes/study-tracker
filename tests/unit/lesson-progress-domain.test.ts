import { describe, expect, it } from "vitest";
import {
  isValidStudySessionDuration,
  normalizeLastPositionSeconds,
  transitionLessonProgress,
  type LessonProgress,
} from "../../src/domain/lessons/lesson-progress";

const completedAt = new Date("2026-12-31T12:18:45.123-03:00");

const pendingLesson: LessonProgress = {
  id: "00000000-0000-4000-8000-000000000001",
  status: "pending",
  lastPositionSeconds: 0,
  durationSeconds: 900,
  completedAt: null,
};

describe("lesson progress domain", () => {
  it("moves pending to in_progress when playback position becomes positive", () => {
    expect(
      transitionLessonProgress(
        pendingLesson,
        { lastPositionSeconds: 42 },
        completedAt,
      ),
    ).toEqual({
      ...pendingLesson,
      status: "in_progress",
      lastPositionSeconds: 42,
    });
  });

  it("moves pending to in_progress, completes, then reopens and clears completedAt", () => {
    const inProgress = transitionLessonProgress(
      pendingLesson,
      { lastPositionSeconds: 42 },
      completedAt,
    );
    const completed = transitionLessonProgress(
      inProgress,
      { status: "completed" },
      completedAt,
    );

    expect(completed).toEqual({
      ...inProgress,
      status: "completed",
      completedAt: "2026-12-31T15:18:45.123Z",
    });
    expect(
      transitionLessonProgress(
        completed,
        { status: "in_progress" },
        new Date("2027-01-01T00:00:00.000Z"),
      ),
    ).toEqual({
      ...completed,
      status: "in_progress",
      completedAt: null,
    });
  });

  it("rejects negative and fractional positions and truncates to lesson duration", () => {
    expect(() => normalizeLastPositionSeconds(-1, 900)).toThrow();
    expect(() => normalizeLastPositionSeconds(1.5, 900)).toThrow();
    expect(normalizeLastPositionSeconds(901, 900)).toBe(900);
    expect(normalizeLastPositionSeconds(0, 900)).toBe(0);
    expect(normalizeLastPositionSeconds(901)).toBe(901);
  });

  it("accepts only non-negative integer study session durations", () => {
    expect(isValidStudySessionDuration(0)).toBe(true);
    expect(isValidStudySessionDuration(3600)).toBe(true);
    expect(isValidStudySessionDuration(-1)).toBe(false);
    expect(isValidStudySessionDuration(1.5)).toBe(false);
    expect(isValidStudySessionDuration(Number.NaN)).toBe(false);
    expect(isValidStudySessionDuration(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
