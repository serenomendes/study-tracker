import "server-only";

import { connection } from "next/server";
import { createPlaylistNotesHandlers } from "./handlers";
import { createPlaylistNotesRepository } from "../../../infra/supabase/playlist-notes-repository";
import { createServerSupabaseClient } from "../../../infra/supabase/server-client";

const handlers = createPlaylistNotesHandlers(() =>
  createPlaylistNotesRepository(createServerSupabaseClient()),
);

export async function GET(request: Request): Promise<Response> {
  await connection();
  return handlers.getPlaylistNotes(request);
}
