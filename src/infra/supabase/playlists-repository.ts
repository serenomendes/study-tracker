import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonInput } from "../../domain/playlists/import-playlist";
import type { YouTubePlaylist } from "../youtube/youtube-playlist-client";

export type StoredPlaylist = {
  id: string;
  youtubePlaylistId: string;
  title: string;
};

function mapPlaylist(row: {
  id: string;
  youtube_playlist_id: string;
  title: string;
}): StoredPlaylist {
  return {
    id: row.id,
    youtubePlaylistId: row.youtube_playlist_id,
    title: row.title,
  };
}

export function createPlaylistsRepository(client: SupabaseClient) {
  return {
    async findByYoutubePlaylistId(
      youtubePlaylistId: string,
    ): Promise<StoredPlaylist | null> {
      const { data, error } = await client
        .from("playlists")
        .select("id, youtube_playlist_id, title")
        .eq("youtube_playlist_id", youtubePlaylistId)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data ? mapPlaylist(data) : null;
    },

    async createPlaylist(
      playlist: Pick<YouTubePlaylist, "youtubePlaylistId" | "title">,
    ): Promise<StoredPlaylist> {
      const { data, error } = await client
        .from("playlists")
        .insert({
          youtube_playlist_id: playlist.youtubePlaylistId,
          title: playlist.title,
        })
        .select("id, youtube_playlist_id, title")
        .single();

      if (error) {
        throw error;
      }

      return mapPlaylist(data);
    },

    async insertLessons(
      playlistId: string,
      lessons: LessonInput[],
    ): Promise<void> {
      const { error } = await client.from("lessons").insert(
        lessons.map((lesson) => ({
          playlist_id: playlistId,
          youtube_video_id: lesson.youtubeVideoId,
          title: lesson.title,
          position: lesson.position,
          duration_seconds: lesson.durationSeconds,
        })),
      );

      if (error) {
        throw error;
      }
    },

    async deletePlaylist(playlistId: string): Promise<void> {
      const { error } = await client
        .from("playlists")
        .delete()
        .eq("id", playlistId);

      if (error) {
        throw error;
      }
    },
  };
}
