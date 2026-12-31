import "server-only";

import { createPlaylistImportHandler } from "./handler";
import { createPlaylistsRepository } from "../../../../infra/supabase/playlists-repository";
import { createServerSupabaseClient } from "../../../../infra/supabase/server-client";
import { createYouTubePlaylistClient } from "../../../../infra/youtube/youtube-playlist-client";

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    console.error("YOUTUBE_API_KEY is not configured.");
    return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
  }

  try {
    const youtube = createYouTubePlaylistClient({ apiKey });
    const handler = createPlaylistImportHandler({
      youtube,
      videoDurations: youtube,
      repository: createPlaylistsRepository(createServerSupabaseClient()),
    });
    return await handler(request);
  } catch (error) {
    console.error("Could not initialize playlist import.", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
    return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
