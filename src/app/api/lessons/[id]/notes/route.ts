import "server-only";

import { createLessonNotesHandlers } from "../../notes-handlers";
import { createLessonNotesRepository } from "../../../../../infra/supabase/lesson-notes-repository";
import { createServerSupabaseClient } from "../../../../../infra/supabase/server-client";

const handlers = createLessonNotesHandlers(() =>
  createLessonNotesRepository(createServerSupabaseClient()),
);

export async function GET(
  _request: Request,
  context: RouteContext<"/api/lessons/[id]/notes">,
): Promise<Response> {
  const { id } = await context.params;
  return handlers.getLessonNotes(id);
}

export async function POST(
  request: Request,
  context: RouteContext<"/api/lessons/[id]/notes">,
): Promise<Response> {
  const { id } = await context.params;
  return handlers.createLessonNote(id, request);
}
