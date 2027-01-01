import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TopicMarker } from "../../domain/topics/topic-markers";

export type LessonNoteDto = {
  id: string;
  lessonId: string;
  contentMd: string;
  timestampSeconds: number | null;
  createdAt: string;
  updatedAt: string;
};

export type LessonNoteInput = {
  contentMd: string;
  timestampSeconds: number | null;
};

type LessonNoteRow = {
  id: string;
  lesson_id: string;
  content_md: string;
  timestamp_seconds: number | null;
  created_at: string;
  updated_at: string;
};

function mapLessonNote(row: LessonNoteRow): LessonNoteDto {
  return {
    id: row.id,
    lessonId: row.lesson_id,
    contentMd: row.content_md,
    timestampSeconds: row.timestamp_seconds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const noteColumns =
  "id, lesson_id, content_md, timestamp_seconds, created_at, updated_at";

export function createLessonNotesRepository(client: SupabaseClient) {
  return {
    async findLessonById(id: string): Promise<{ id: string } | null> {
      const { data, error } = await client
        .from("lessons")
        .select("id")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data ? { id: data.id } : null;
    },

    async listByLessonId(id: string): Promise<LessonNoteDto[]> {
      const { data, error } = await client
        .from("lesson_notes")
        .select(noteColumns)
        .eq("lesson_id", id)
        .order("timestamp_seconds", {
          ascending: true,
          nullsFirst: false,
        })
        .order("created_at", { ascending: true });

      if (error) {
        throw error;
      }

      return data.map((row) => mapLessonNote(row));
    },

    async create(
      input: LessonNoteInput & { lessonId: string },
    ): Promise<LessonNoteDto> {
      const { data, error } = await client
        .from("lesson_notes")
        .insert({
          lesson_id: input.lessonId,
          content_md: input.contentMd,
          timestamp_seconds: input.timestampSeconds,
        })
        .select(noteColumns)
        .single();

      if (error) {
        throw error;
      }

      return mapLessonNote(data);
    },

    async update(
      id: string,
      input: Partial<LessonNoteInput>,
    ): Promise<LessonNoteDto | null> {
      const updates: {
        content_md?: string;
        timestamp_seconds?: number | null;
      } = {};
      if (input.contentMd !== undefined) {
        updates.content_md = input.contentMd;
      }
      if (input.timestampSeconds !== undefined) {
        updates.timestamp_seconds = input.timestampSeconds;
      }

      const { data, error } = await client
        .from("lesson_notes")
        .update(updates)
        .eq("id", id)
        .select(noteColumns)
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data ? mapLessonNote(data) : null;
    },

    async syncTopicMarkers(
      noteId: string,
      markers: TopicMarker[],
    ): Promise<void> {
      const { error } = await client.rpc("sync_note_topic_markers", {
        p_note_id: noteId,
        p_markers: markers.map((marker) => ({
          marker_kind: marker.kind,
          label: marker.label,
          slug: marker.slug,
        })),
      });

      if (error) {
        throw error;
      }
    },

    async delete(id: string): Promise<boolean> {
      const { data, error } = await client
        .from("lesson_notes")
        .delete()
        .eq("id", id)
        .select("id")
        .maybeSingle();

      if (error) {
        throw error;
      }

      return data !== null;
    },
  };
}
