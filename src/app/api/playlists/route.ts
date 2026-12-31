import "server-only";

import { createPlaylistReadHandlers } from "./read-handlers";
import { createPlaylistsReadRepository } from "../../../infra/supabase/playlists-read-repository";
import { createServerSupabaseClient } from "../../../infra/supabase/server-client";

const handlers = createPlaylistReadHandlers(() =>
  createPlaylistsReadRepository(createServerSupabaseClient()),
);

export async function GET(): Promise<Response> {
  return handlers.listPlaylists();
}
