import "server-only";

import { createLessonNotesHandlers } from "../../lessons/notes-handlers";
import { createLessonNotesRepository } from "../../../../infra/supabase/lesson-notes-repository";
import { createServerSupabaseClient } from "../../../../infra/supabase/server-client";

const handlers = createLessonNotesHandlers(() =>
  createLessonNotesRepository(createServerSupabaseClient()),
);

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/notes/[noteId]">,
): Promise<Response> {
  const { noteId } = await context.params;
  return handlers.patchNote(noteId, request);
}

export async function DELETE(
  _request: Request,
  context: RouteContext<"/api/notes/[noteId]">,
): Promise<Response> {
  const { noteId } = await context.params;
  return handlers.deleteNote(noteId);
}
