import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  LessonProgress,
  LessonProgressStatus,
} from "../../domain/lessons/lesson-progress";

export type StudySessionDto = {
  id: string;
  lessonId: string;
  durationSeconds: number;
  startedAt: string;
  endedAt?: string;
};

export type StudySessionInput = {
  lessonId: string;
  durationSeconds: number;
  startedAt: string;
  endedAt?: string;
};

type LessonProgressRow = {
  id: string;
  progress_status: string;
  last_position_seconds: number;
  duration_seconds: number | null;
  completed_at: string | null;
};

type StudySessionRow = {
  id: string;
  lesson_id: string;
  duration_seconds: number;
  started_at: string;
  ended_at: string | null;
};

function isLessonProgressStatus(value: string): value is LessonProgressStatus {
  return value === "pending" || value === "in_progress" || value === "completed";
}

function toIsoUtc(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Supabase returned an invalid timestamp.");
  }
  return date.toISOString();
}

function mapLessonProgress(row: LessonProgressRow): LessonProgress {
  if (!isLessonProgressStatus(row.progress_status)) {
    throw new Error("Supabase returned an invalid lesson progress status.");
  }
  if (
    !Number.isSafeInteger(row.last_position_seconds) ||
    row.last_position_seconds < 0 ||
    (row.duration_seconds !== null &&
      (!Number.isSafeInteger(row.duration_seconds) ||
        row.duration_seconds < 0))
  ) {
    throw new Error("Supabase returned invalid lesson progress values.");
  }

  return {
    id: row.id,
    status: row.progress_status,
    lastPositionSeconds: row.last_position_seconds,
    durationSeconds: row.duration_seconds,
    completedAt:
      row.completed_at === null ? null : toIsoUtc(row.completed_at),
  };
}

function mapStudySession(row: StudySessionRow): StudySessionDto {
  return {
    id: row.id,
    lessonId: row.lesson_id,
    durationSeconds: row.duration_seconds,
    startedAt: toIsoUtc(row.started_at),
    ...(row.ended_at === null ? {} : { endedAt: toIsoUtc(row.ended_at) }),
  };
}

const lessonColumns =
  "id, progress_status, last_position_seconds, duration_seconds, completed_at";
const sessionColumns =
  "id, lesson_id, duration_seconds, started_at, ended_at";

export function createLessonProgressRepository(client: SupabaseClient) {
  return {
    async findLessonById(id: string): Promise<LessonProgress | null> {
      const { data, error } = await client
        .from("lessons")
        .select(lessonColumns)
        .eq("id", id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data ? mapLessonProgress(data) : null;
    },

    async updateProgress(
      id: string,
      progress: LessonProgress,
    ): Promise<LessonProgress | null> {
      const { data, error } = await client
        .from("lessons")
        .update({
          progress_status: progress.status,
          last_position_seconds: progress.lastPositionSeconds,
          completed_at: progress.completedAt,
          completed: progress.status === "completed",
        })
        .eq("id", id)
        .select(lessonColumns)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data ? mapLessonProgress(data) : null;
    },

    async createSession(input: StudySessionInput): Promise<StudySessionDto> {
      const { data, error } = await client
        .from("study_sessions")
        .insert({
          lesson_id: input.lessonId,
          session_type: "theory",
          duration_seconds: input.durationSeconds,
          started_at: input.startedAt,
          ...(input.endedAt === undefined ? {} : { ended_at: input.endedAt }),
        })
        .select(sessionColumns)
        .single();

      if (error) {
        throw error;
      }

      return mapStudySession(data);
    },
  };
}
