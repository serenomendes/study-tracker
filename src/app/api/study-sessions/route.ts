import "server-only";

import { createStudySessionHandlers } from "./handlers";
import { createLessonProgressRepository } from "../../../infra/supabase/lesson-progress-repository";
import { createServerSupabaseClient } from "../../../infra/supabase/server-client";

const handlers = createStudySessionHandlers(() =>
  createLessonProgressRepository(createServerSupabaseClient()),
);

export async function POST(request: Request): Promise<Response> {
  return handlers.createSession(request);
}
