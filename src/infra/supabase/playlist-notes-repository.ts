import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  paginatePlaylistNotes,
  type PlaylistNoteRecord,
  type PlaylistNotesQuery,
} from "../../domain/notes/playlist-notes-query";

type JoinedPlaylistNoteRow = {
  id: string;
  lesson_id: string;
  content_md: string;
  timestamp_seconds: number | null;
  created_at: string;
  updated_at: string;
  lessons:
    | {
        id: string;
        playlist_id: string;
        title: string;
        position: number;
      }
    | {
        id: string;
        playlist_id: string;
        title: string;
        position: number;
      }[]
    | null;
};

const noteColumns =
  "id, lesson_id, content_md, timestamp_seconds, created_at, updated_at, lessons!inner(id, playlist_id, title, position)";

const pageSize = 1000;

function isValidNonNegativeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function toIsoUtc(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Supabase returned an invalid playlist note timestamp.");
  }
  return date.toISOString();
}

function mapJoinedRow(row: JoinedPlaylistNoteRow): PlaylistNoteRecord {
  const lesson = Array.isArray(row.lessons) ? row.lessons[0] : row.lessons;
  if (
    !lesson ||
    !isValidNonNegativeInteger(lesson.position) ||
    (row.timestamp_seconds !== null &&
      !isValidNonNegativeInteger(row.timestamp_seconds))
  ) {
    throw new Error("Supabase returned invalid playlist note values.");
  }

  return {
    id: row.id,
    playlistId: lesson.playlist_id,
    lessonId: row.lesson_id,
    lessonTitle: lesson.title,
    lessonPosition: lesson.position,
    contentMd: row.content_md,
    timestampSeconds: row.timestamp_seconds,
    createdAt: toIsoUtc(row.created_at),
    updatedAt: toIsoUtc(row.updated_at),
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function readNotesPage(
  client: SupabaseClient,
  query: PlaylistNotesQuery,
  offset: number,
): Promise<{ rows: PlaylistNoteRecord[]; count: number | null }> {
  const baseQuery = client
    .from("lesson_notes")
    .select(noteColumns, { count: "exact" })
    .eq("lessons.playlist_id", query.playlistId);
  const lessonQuery = query.lessonId
    ? baseQuery.eq("lesson_id", query.lessonId)
    : baseQuery;
  const searchQuery = query.q
    ? lessonQuery.ilike("content_md", `%${escapeLikePattern(query.q)}%`)
    : lessonQuery;
  const { data, error, count } = await searchQuery
    .order("position", { ascending: true, referencedTable: "lessons" })
    .order("timestamp_seconds", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(offset, offset + pageSize - 1);

  if (error) {
    throw error;
  }

  return {
    rows: (data ?? []).map((row: JoinedPlaylistNoteRow) =>
      mapJoinedRow(row),
    ),
    count,
  };
}

export function createPlaylistNotesRepository(client: SupabaseClient) {
  return {
    async findPlaylistById(id: string): Promise<{ id: string } | null> {
      const { data, error } = await client
        .from("playlists")
        .select("id")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data ? { id: data.id } : null;
    },

    async findLessonInPlaylist(
      playlistId: string,
      lessonId: string,
    ): Promise<{ id: string; playlistId: string } | null> {
      const { data, error } = await client
        .from("lessons")
        .select("id, playlist_id")
        .eq("id", lessonId)
        .eq("playlist_id", playlistId)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data
        ? { id: data.id, playlistId: data.playlist_id }
        : null;
    },

    async listByPlaylistId(query: PlaylistNotesQuery) {
      const notes: PlaylistNoteRecord[] = [];

      for (let offset = 0; ; offset += pageSize) {
        const page = await readNotesPage(client, query, offset);
        notes.push(...page.rows);
        if (page.rows.length < pageSize) {
          break;
        }
      }

      return paginatePlaylistNotes(notes, query);
    },
  };
}
