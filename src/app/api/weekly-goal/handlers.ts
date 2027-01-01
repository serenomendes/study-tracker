import "server-only";

import type { WeeklyStudyGoal } from "../../../domain/today/today-queue";

type WeeklyGoalData = {
  goal: WeeklyStudyGoal | null;
  progress: {
    dailyTargetMinutes: number;
    weeklyTargetMinutes: number;
    todayMinutes: number;
    weekMinutes: number;
  } | null;
};

type WeeklyGoalRepository = {
  getWeeklyGoalData(now: Date): Promise<WeeklyGoalData>;
  saveWeeklyGoal(goal: WeeklyStudyGoal): Promise<WeeklyGoalData>;
};

function internalError(error: unknown): Response {
  console.error("Weekly goal request failed.", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseWeeklyGoal(value: unknown): WeeklyStudyGoal | null {
  const dailyTargetMinutes = isRecord(value)
    ? value.dailyTargetMinutes
    : undefined;
  const weeklyTargetMinutes = isRecord(value)
    ? value.weeklyTargetMinutes
    : undefined;

  if (
    typeof dailyTargetMinutes !== "number" ||
    !Number.isSafeInteger(dailyTargetMinutes) ||
    dailyTargetMinutes <= 0 ||
    typeof weeklyTargetMinutes !== "number" ||
    !Number.isSafeInteger(weeklyTargetMinutes) ||
    weeklyTargetMinutes <= 0
  ) {
    return null;
  }

  return {
    dailyTargetMinutes,
    weeklyTargetMinutes,
  };
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function createWeeklyGoalHandlers(
  getRepository: () => WeeklyGoalRepository,
  getNow: () => Date = () => new Date(),
) {
  return {
    async getWeeklyGoal(): Promise<Response> {
      try {
        const data = await getRepository().getWeeklyGoalData(getNow());
        return Response.json(data);
      } catch (error) {
        return internalError(error);
      }
    },

    async putWeeklyGoal(request: Request): Promise<Response> {
      const goal = parseWeeklyGoal(await readJson(request));
      if (!goal) {
        return Response.json({ code: "INVALID_WEEKLY_GOAL" }, { status: 400 });
      }

      try {
        const data = await getRepository().saveWeeklyGoal(goal);
        return Response.json(data);
      } catch (error) {
        return internalError(error);
      }
    },
  };
}
