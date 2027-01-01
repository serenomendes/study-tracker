import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildTodayQueue,
  resolveActivePlaylistId,
  type StudySessionForGoal,
  type TodayQueueLesson,
} from "../../domain/today/today-queue";
import { createWeeklyGoalRepository } from "./weekly-goal-repository";

type LessonRow = {
  id: string;
  playlist_id: string;
  title: string;
  position: number;
  created_at: string;
  updated_at: string;
  progress_status: string;
  last_position_seconds: number;
  completed_at: string | null;
  last_reviewed_at: string | null;
};

type SessionRow = {
  lesson_id: string | null;
  started_at: string;
  duration_seconds: number;
};

type PlaylistRow = {
  id: string;
};

function isProgressStatus(
  value: string,
): value is TodayQueueLesson["progressStatus"] {
  return value === "pending" || value === "in_progress" || value === "completed";
}

function toIsoUtc(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Supabase returned an invalid activity timestamp.");
  }
  return date.toISOString();
}

function mapLesson(row: LessonRow): TodayQueueLesson {
  if (
    !isProgressStatus(row.progress_status) ||
    !Number.isSafeInteger(row.position) ||
    row.position < 0 ||
    !Number.isSafeInteger(row.last_position_seconds) ||
    row.last_position_seconds < 0
  ) {
    throw new Error("Supabase returned invalid today-queue lesson values.");
  }

  return {
    lessonId: row.id,
    playlistId: row.playlist_id,
    title: row.title,
    position: row.position,
    createdAt: toIsoUtc(row.created_at),
    updatedAt: toIsoUtc(row.updated_at),
    progressStatus: row.progress_status,
    lastPositionSeconds: row.last_position_seconds,
    lastSessionAt: null,
    completedAt: row.completed_at === null ? null : toIsoUtc(row.completed_at),
    lastReviewedAt:
      row.last_reviewed_at === null ? null : toIsoUtc(row.last_reviewed_at),
  };
}

async function readAllSessions(
  client: SupabaseClient,
): Promise<StudySessionForGoal[]> {
  const pageSize = 1000;
  const sessions: StudySessionForGoal[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client
      .from("study_sessions")
      .select("lesson_id, started_at, duration_seconds")
      .order("started_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw error;
    }

    const page = (data ?? []).map((row: SessionRow) => ({
      lessonId: row.lesson_id,
      startedAt: toIsoUtc(row.started_at),
      durationSeconds: row.duration_seconds,
    }));
    sessions.push(...page);
    if (page.length < pageSize) {
      return sessions;
    }
  }
}

export function createTodayQueueRepository(client: SupabaseClient) {
  const weeklyGoalRepository = createWeeklyGoalRepository(client);

  return {
    async getTodayQueueData(now: Date, requestedPlaylistId: string | null) {
      const [lessonResult, playlistResult, sessions, weeklyGoalData] =
        await Promise.all([
          client
            .from("lessons")
            .select(
              "id, playlist_id, title, position, created_at, updated_at, progress_status, last_position_seconds, completed_at, last_reviewed_at",
            )
            .order("position", { ascending: true }),
          client.from("playlists").select("id"),
          readAllSessions(client),
          weeklyGoalRepository.getWeeklyGoalData(now),
        ]);

      if (lessonResult.error) {
        throw lessonResult.error;
      }
      if (playlistResult.error) {
        throw playlistResult.error;
      }

      const lessons = (lessonResult.data ?? []).map((row: LessonRow) =>
        mapLesson(row),
      );
      const playlistIds = (playlistResult.data ?? []).map(
        (row: PlaylistRow) => row.id,
      );
      const latestSessionByLessonId = new Map<string, string>();
      for (const session of sessions) {
        if (
          session.lessonId &&
          !latestSessionByLessonId.has(session.lessonId)
        ) {
          latestSessionByLessonId.set(session.lessonId, session.startedAt);
        }
      }

      const lessonsWithActivity = lessons.map((lesson) => ({
        ...lesson,
        lastSessionAt: latestSessionByLessonId.get(lesson.lessonId) ?? null,
      }));
      const activePlaylistId = resolveActivePlaylistId({
        requestedPlaylistId,
        availablePlaylistIds: playlistIds,
        lessons: lessonsWithActivity,
        sessions,
      });

      return {
        items: buildTodayQueue(lessonsWithActivity, {
          activePlaylistId,
          now,
        }),
        goalProgress: weeklyGoalData.progress,
      };
    },
  };
}
