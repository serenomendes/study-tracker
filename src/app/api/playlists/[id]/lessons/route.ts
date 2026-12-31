import "server-only";

import { createPlaylistReadHandlers } from "../../read-handlers";
import { createPlaylistsReadRepository } from "../../../../../infra/supabase/playlists-read-repository";
import { createServerSupabaseClient } from "../../../../../infra/supabase/server-client";

const handlers = createPlaylistReadHandlers(() =>
  createPlaylistsReadRepository(createServerSupabaseClient()),
);

export async function GET(
  _request: Request,
  context: RouteContext<"/api/playlists/[id]/lessons">,
): Promise<Response> {
  const { id } = await context.params;
  return handlers.getPlaylistLessons(id);
}
