import "server-only";

import type {
  PlaylistSummary,
  ReadableLesson,
  ReadablePlaylist,
} from "../../../infra/supabase/playlists-read-repository";

type PlaylistReadRepository = {
  listPlaylists(): Promise<PlaylistSummary[]>;
  findPlaylistById(id: string): Promise<ReadablePlaylist | null>;
  listLessonsByPlaylistId(id: string): Promise<ReadableLesson[]>;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function internalError(operation: string, error: unknown): Response {
  console.error(`Playlist ${operation} failed.`, {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

export function createPlaylistReadHandlers(
  getRepository: () => PlaylistReadRepository,
) {
  return {
    async listPlaylists(): Promise<Response> {
      try {
        const playlists = await getRepository().listPlaylists();
        return Response.json({
          playlists: playlists.map((playlist) => ({
            ...playlist,
            channelTitle: null,
          })),
        });
      } catch (error) {
        return internalError("list", error);
      }
    },

    async getPlaylistLessons(id: string): Promise<Response> {
      if (!uuidPattern.test(id)) {
        return Response.json(
          { code: "INVALID_PLAYLIST_ID" },
          { status: 400 },
        );
      }

      try {
        const repository = getRepository();
        const playlist = await repository.findPlaylistById(id);
        if (!playlist) {
          return Response.json(
            { code: "PLAYLIST_NOT_FOUND" },
            { status: 404 },
          );
        }

        const lessons = await repository.listLessonsByPlaylistId(id);
        return Response.json({
          playlist: { ...playlist, channelTitle: null },
          lessons: lessons.map((lesson) => ({
            ...lesson,
            status: "available",
          })),
        });
      } catch (error) {
        return internalError("lesson list", error);
      }
    },
  };
}
