import "server-only";

import {
  mapPlaylistNoteToDto,
  parsePlaylistNotesQuery,
  type PlaylistNotesQuery,
  type PlaylistNoteRecord,
} from "../../../domain/notes/playlist-notes-query";

type PlaylistNotesRepository = {
  findPlaylistById(id: string): Promise<{ id: string } | null>;
  findLessonInPlaylist(
    playlistId: string,
    lessonId: string,
  ): Promise<{ id: string; playlistId: string } | null>;
  listByPlaylistId(query: PlaylistNotesQuery): Promise<{
    items: PlaylistNoteRecord[];
    totalCount: number;
    nextCursor: string | null;
  }>;
};

function internalError(error: unknown): Response {
  console.error("Playlist notes request failed.", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

export function createPlaylistNotesHandlers(
  getRepository: () => PlaylistNotesRepository,
) {
  return {
    async getPlaylistNotes(request: Request): Promise<Response> {
      const query = parsePlaylistNotesQuery(
        new URL(request.url).searchParams,
      );
      if (!query) {
        return Response.json(
          { code: "INVALID_NOTES_QUERY" },
          { status: 400 },
        );
      }

      try {
        const repository = getRepository();
        const playlist = await repository.findPlaylistById(query.playlistId);
        if (!playlist) {
          return Response.json(
            { code: "PLAYLIST_NOT_FOUND" },
            { status: 404 },
          );
        }

        if (
          query.lessonId &&
          !(await repository.findLessonInPlaylist(
            query.playlistId,
            query.lessonId,
          ))
        ) {
          return Response.json(
            { code: "PLAYLIST_NOT_FOUND" },
            { status: 404 },
          );
        }

        const page = await repository.listByPlaylistId(query);
        return Response.json({
          playlistId: query.playlistId,
          scope: query.lessonId ? "lesson" : "playlist",
          totalCount: page.totalCount,
          nextCursor: page.nextCursor,
          items: page.items.map(mapPlaylistNoteToDto),
        });
      } catch (error) {
        return internalError(error);
      }
    },
  };
}
