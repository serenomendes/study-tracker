import "server-only";

import { createLessonProgressHandlers } from "../../progress-handlers";
import { createLessonProgressReadHandlers } from "../../progress-read-handlers";
import { createLessonProgressRepository } from "../../../../../infra/supabase/lesson-progress-repository";
import { createServerSupabaseClient } from "../../../../../infra/supabase/server-client";

const handlers = createLessonProgressHandlers(() =>
  createLessonProgressRepository(createServerSupabaseClient()),
);
const readHandlers = createLessonProgressReadHandlers(() =>
  createLessonProgressRepository(createServerSupabaseClient()),
);

export async function GET(
  _request: Request,
  context: RouteContext<"/api/lessons/[id]/progress">,
): Promise<Response> {
  const { id } = await context.params;
  return readHandlers.getProgress(id);
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/lessons/[id]/progress">,
): Promise<Response> {
  const { id } = await context.params;
  return handlers.patchProgress(id, request);
}
