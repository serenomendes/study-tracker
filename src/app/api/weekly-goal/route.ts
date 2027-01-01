import "server-only";

import { connection } from "next/server";
import { createWeeklyGoalHandlers } from "./handlers";
import { createWeeklyGoalRepository } from "../../../infra/supabase/weekly-goal-repository";
import { createServerSupabaseClient } from "../../../infra/supabase/server-client";

const handlers = createWeeklyGoalHandlers(() =>
  createWeeklyGoalRepository(createServerSupabaseClient()),
);

export async function GET(): Promise<Response> {
  await connection();
  return handlers.getWeeklyGoal();
}

export async function PUT(request: Request): Promise<Response> {
  return handlers.putWeeklyGoal(request);
}
