import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculateWeeklyGoalProgress,
  type StudySessionForGoal,
  type WeeklyStudyGoal,
} from "../../domain/today/today-queue";

type WeeklyGoalRow = {
  daily_target_minutes: number;
  weekly_target_minutes: number;
};

type StudySessionRow = {
  started_at: string;
  duration_seconds: number;
};

function mapGoal(row: WeeklyGoalRow): WeeklyStudyGoal {
  if (
    !Number.isSafeInteger(row.daily_target_minutes) ||
    row.daily_target_minutes <= 0 ||
    !Number.isSafeInteger(row.weekly_target_minutes) ||
    row.weekly_target_minutes <= 0
  ) {
    throw new Error("Supabase returned invalid weekly goal values.");
  }

  return {
    dailyTargetMinutes: row.daily_target_minutes,
    weeklyTargetMinutes: row.weekly_target_minutes,
  };
}

function startOfUtcWeek(now: Date): Date {
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const start = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return new Date(start - daysSinceMonday * 24 * 60 * 60 * 1000);
}

export function createWeeklyGoalRepository(client: SupabaseClient) {
  async function getProgress(
    goal: WeeklyStudyGoal,
    now: Date,
  ) {
    const { data, error } = await client
      .from("study_sessions")
      .select("started_at, duration_seconds")
      .gte("started_at", startOfUtcWeek(now).toISOString())
      .lte("started_at", now.toISOString());

    if (error) {
      throw error;
    }

    const sessions: StudySessionForGoal[] = (data ?? []).map(
      (row: StudySessionRow) => ({
        startedAt: row.started_at,
        durationSeconds: row.duration_seconds,
      }),
    );
    return calculateWeeklyGoalProgress(sessions, goal, now);
  }

  return {
    async getWeeklyGoalData(now: Date) {
      const { data, error } = await client
        .from("weekly_study_goals")
        .select("daily_target_minutes, weekly_target_minutes")
        .eq("id", 1)
        .maybeSingle();

      if (error) {
        throw error;
      }
      if (!data) {
        return { goal: null, progress: null };
      }

      const goal = mapGoal(data);
      return {
        goal,
        progress: await getProgress(goal, now),
      };
    },

    async saveWeeklyGoal(input: WeeklyStudyGoal) {
      const now = new Date();
      const { data, error } = await client
        .from("weekly_study_goals")
        .upsert(
          {
            id: 1,
            daily_target_minutes: input.dailyTargetMinutes,
            weekly_target_minutes: input.weeklyTargetMinutes,
            updated_at: now.toISOString(),
          },
          { onConflict: "id" },
        )
        .select("daily_target_minutes, weekly_target_minutes")
        .single();

      if (error) {
        throw error;
      }

      const goal = mapGoal(data);
      return {
        goal,
        progress: await getProgress(goal, now),
      };
    },
  };
}
