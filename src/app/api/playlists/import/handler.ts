import "server-only";

import {
  mapPlaylistItemsToLessons,
  type LessonInput,
} from "../../../../domain/playlists/import-playlist";
import { parseYouTubePlaylistId } from "../../../../domain/playlists/parse-youtube-playlist-id";
import { YouTubeApiError, type YouTubePlaylist } from "../../../../infra/youtube/youtube-playlist-client";
import type { StoredPlaylist } from "../../../../infra/supabase/playlists-repository";

type PlaylistRepository = {
  findByYoutubePlaylistId(
    youtubePlaylistId: string,
  ): Promise<StoredPlaylist | null>;
  createPlaylist(
    playlist: Pick<YouTubePlaylist, "youtubePlaylistId" | "title">,
  ): Promise<StoredPlaylist>;
  insertLessons(playlistId: string, lessons: LessonInput[]): Promise<void>;
  deletePlaylist(playlistId: string): Promise<void>;
};

type YouTubeClient = {
  getPlaylist(playlistId: string): Promise<YouTubePlaylist | null>;
  listPlaylistItems(playlistId: string): Promise<
    Array<{
      videoId: string | null;
      title: string;
      thumbnailUrl: string | null;
      durationSeconds: number;
      position: number;
    }>
  >;
};

type VideoDurationLookup = {
  getVideoDurations(videoIds: string[]): Promise<Map<string, number>>;
};

function jsonResponse(body: object, status: number): Response {
  return Response.json(body, { status });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

function getSafeErrorDetails(error: unknown): Record<string, string | number> {
  if (error instanceof YouTubeApiError) {
    return {
      type: error.name,
      status: error.status,
      ...(error.reason ? { reason: error.reason } : {}),
    };
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return {
      type: error instanceof Error ? error.name : "DatabaseError",
      code: error.code,
    };
  }

  if (error instanceof Error) {
    return { type: error.name };
  }

  return { type: "UnknownError" };
}

function getYouTubeErrorResponse(error: YouTubeApiError): Response {
  if (
    error.reason === "quotaExceeded" ||
    error.reason === "dailyLimitExceeded"
  ) {
    return jsonResponse({ code: "QUOTA_EXCEEDED" }, 429);
  }

  if (
    error.status === 429 ||
    error.reason === "rateLimitExceeded" ||
    error.reason === "userRateLimitExceeded"
  ) {
    return jsonResponse({ code: "RATE_LIMITED" }, 429);
  }

  if (
    error.reason === "playlistItemsNotAccessible" ||
    error.reason === "playlistNotFound"
  ) {
    return jsonResponse({ code: "NOT_FOUND" }, 404);
  }

  if (error.reason === "timeout" || error.status === 504) {
    return jsonResponse({ code: "UPSTREAM_TIMEOUT" }, 504);
  }

  if (error.status === 502 || error.status >= 500) {
    return jsonResponse({ code: "YOUTUBE_UNAVAILABLE" }, 502);
  }

  return jsonResponse({ code: "INTERNAL_ERROR" }, 500);
}

export function createPlaylistImportHandler({
  youtube,
  repository,
  videoDurations,
}: {
  youtube: YouTubeClient;
  repository: PlaylistRepository;
  videoDurations?: VideoDurationLookup;
}) {
  return async function handleImport(request: Request): Promise<Response> {
    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return jsonResponse({ code: "VALIDATION_ERROR" }, 400);
    }

    if (
      typeof input !== "object" ||
      input === null ||
      !("urlOrId" in input) ||
      typeof input.urlOrId !== "string"
    ) {
      return jsonResponse({ code: "VALIDATION_ERROR" }, 400);
    }

    let youtubePlaylistId: string;
    try {
      youtubePlaylistId = parseYouTubePlaylistId(input.urlOrId);
    } catch {
      return jsonResponse({ code: "VALIDATION_ERROR" }, 400);
    }

    try {
      const existing = await repository.findByYoutubePlaylistId(
        youtubePlaylistId,
      );
      if (existing) {
        return jsonResponse(
          { code: "ALREADY_EXISTS", playlistId: existing.id },
          409,
        );
      }

      const playlist = await youtube.getPlaylist(youtubePlaylistId);
      if (!playlist) {
        return jsonResponse({ code: "NOT_FOUND" }, 404);
      }

      const items = await youtube.listPlaylistItems(youtubePlaylistId);
      const durationByVideoId = videoDurations
        ? await videoDurations.getVideoDurations(
            items.flatMap((item) => (item.videoId ? [item.videoId] : [])),
          )
        : undefined;
      const itemsWithDurations = durationByVideoId
        ? items.map((item) => ({
            ...item,
            durationSeconds: item.videoId
              ? (durationByVideoId.get(item.videoId) ?? 0)
              : 0,
          }))
        : items;
      const lessons = mapPlaylistItemsToLessons(itemsWithDurations);
      if (lessons.length === 0) {
        return jsonResponse({ code: "NOT_FOUND" }, 404);
      }

      let storedPlaylist: StoredPlaylist;
      try {
        storedPlaylist = await repository.createPlaylist({
          youtubePlaylistId: playlist.youtubePlaylistId,
          title: playlist.title,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          const duplicate = await repository.findByYoutubePlaylistId(
            youtubePlaylistId,
          );
          return jsonResponse(
            {
              code: "ALREADY_EXISTS",
              ...(duplicate ? { playlistId: duplicate.id } : {}),
            },
            409,
          );
        }
        throw error;
      }

      try {
        await repository.insertLessons(storedPlaylist.id, lessons);
      } catch (error) {
        let cleanupError: unknown;
        try {
          await repository.deletePlaylist(storedPlaylist.id);
        } catch (errorDuringCleanup) {
          cleanupError = errorDuringCleanup;
        }

        console.error("Playlist lesson insertion failed; cleanup was attempted.", {
          insertError: getSafeErrorDetails(error),
          ...(cleanupError
            ? { cleanupError: getSafeErrorDetails(cleanupError) }
            : { cleanupError: "none" }),
          playlistId: storedPlaylist.id,
        });
        return jsonResponse({ code: "INTERNAL_ERROR" }, 500);
      }

      return jsonResponse(
        {
          playlist: {
            id: storedPlaylist.id,
            youtubePlaylistId: playlist.youtubePlaylistId,
            title: playlist.title,
            channelTitle: playlist.channelTitle,
            thumbnailUrl: playlist.thumbnailUrl,
            totalLessons: lessons.length,
          },
        },
        201,
      );
    } catch (error) {
      if (error instanceof YouTubeApiError) {
        return getYouTubeErrorResponse(error);
      }

      console.error("Playlist import failed.", getSafeErrorDetails(error));
      return jsonResponse({ code: "INTERNAL_ERROR" }, 500);
    }
  };
}
