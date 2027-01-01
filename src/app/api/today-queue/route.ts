import "server-only";

import { connection } from "next/server";
import { createTodayQueueHandlers } from "./handlers";
import { createTodayQueueRepository } from "../../../infra/supabase/today-queue-repository";
import { createServerSupabaseClient } from "../../../infra/supabase/server-client";

const handlers = createTodayQueueHandlers(() =>
  createTodayQueueRepository(createServerSupabaseClient()),
);

export async function GET(request: Request): Promise<Response> {
  await connection();
  return handlers.getTodayQueue(request);
}
