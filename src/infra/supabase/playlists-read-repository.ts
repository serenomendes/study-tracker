import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export type PlaylistSummary = {
  id: string;
  youtubePlaylistId: string;
  title: string;
  createdAt: string;
  lessonCount: number;
};

export type ReadablePlaylist = Pick<
  PlaylistSummary,
  "id" | "youtubePlaylistId" | "title"
>;

export type ReadableLesson = {
  id: string;
  youtubeVideoId: string;
  title: string;
  position: number;
  durationSeconds: number;
};

type PlaylistSummaryRow = {
  id: string;
  youtube_playlist_id: string;
  title: string;
  created_at: string;
  lessons: Array<{ count: number }> | null;
};

function mapPlaylistSummary(row: PlaylistSummaryRow): PlaylistSummary {
  const firstLessonCount = row.lessons?.[0]?.count;
  const lessonCount = firstLessonCount ?? 0;

  if (!Number.isInteger(lessonCount) || lessonCount < 0) {
    throw new Error("Supabase returned an invalid playlist lesson count.");
  }

  const createdAt = new Date(row.created_at);
  if (Number.isNaN(createdAt.getTime())) {
    throw new Error("Supabase returned an invalid playlist creation time.");
  }

  return {
    id: row.id,
    youtubePlaylistId: row.youtube_playlist_id,
    title: row.title,
    createdAt: createdAt.toISOString(),
    lessonCount,
  };
}

function mapPlaylist(row: {
  id: string;
  youtube_playlist_id: string;
  title: string;
}): ReadablePlaylist {
  return {
    id: row.id,
    youtubePlaylistId: row.youtube_playlist_id,
    title: row.title,
  };
}

function mapLesson(row: {
  id: string;
  youtube_video_id: string;
  title: string;
  position: number;
  duration_seconds: number;
}): ReadableLesson {
  return {
    id: row.id,
    youtubeVideoId: row.youtube_video_id,
    title: row.title,
    position: row.position,
    durationSeconds: row.duration_seconds,
  };
}

export function createPlaylistsReadRepository(client: SupabaseClient) {
  return {
    async listPlaylists(): Promise<PlaylistSummary[]> {
      const { data, error } = await client
        .from("playlists")
        .select("id, youtube_playlist_id, title, created_at, lessons(count)")
        .order("created_at", { ascending: false });

      if (error) {
        throw error;
      }

      return data.map((row) => mapPlaylistSummary(row));
    },

    async findPlaylistById(id: string): Promise<ReadablePlaylist | null> {
      const { data, error } = await client
        .from("playlists")
        .select("id, youtube_playlist_id, title")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data ? mapPlaylist(data) : null;
    },

    async listLessonsByPlaylistId(id: string): Promise<ReadableLesson[]> {
      const { data, error } = await client
        .from("lessons")
        .select(
          "id, youtube_video_id, title, position, duration_seconds",
        )
        .eq("playlist_id", id)
        .order("position", { ascending: true });

      if (error) {
        throw error;
      }

      return data.map((row) => mapLesson(row));
    },
  };
}
