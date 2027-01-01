import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

type TopicRow = {
  id: string;
  slug: string;
  label: string;
};

type LessonJoinRow = {
  id: string;
  playlist_id: string;
  title: string;
  position: number;
};

type LessonNoteJoinRow = {
  id: string;
  lesson_id: string;
  content_md: string;
  timestamp_seconds: number | null;
  created_at: string;
  lessons: LessonJoinRow | LessonJoinRow[] | null;
};

type NoteTopicJoinRow = {
  note_id: string;
  topic_id: string;
  lesson_notes: LessonNoteJoinRow | LessonNoteJoinRow[] | null;
};

type RelatedTopicJoinRow = {
  note_id: string;
  topic_id: string;
  topics:
    | { slug: string; label: string }
    | { slug: string; label: string }[]
    | null;
};

type TopicResourceRow = {
  id: string;
  topic_id: string;
  kind: "article_link" | "text_block";
  title: string;
  url: string | null;
  url_normalized: string | null;
  summary: string | null;
  content_markdown: string | null;
  created_at: string;
};

type TopicResourceInsert = {
  topicId: string;
  kind: "article_link" | "text_block";
  title: string;
  url: string | null;
  summary: string | null;
  contentMarkdown: string | null;
};

const topicColumns = "id, slug, label";
const topicResourceColumns =
  "id, topic_id, kind, title, url, url_normalized, summary, content_markdown, created_at";

function unwrapOne<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value;
}

function mapTopicResource(row: TopicResourceRow) {
  return {
    id: row.id,
    topicId: row.topic_id,
    kind: row.kind,
    title: row.title,
    url: row.url,
    urlNormalized: row.url_normalized,
    summary: row.summary,
    contentMarkdown: row.content_markdown,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function createTopicHubRepository(client: SupabaseClient) {
  return {
    async findTopicBySlug(slug: string): Promise<TopicRow | null> {
      const { data, error } = await client
        .from("topics")
        .select(topicColumns)
        .eq("slug", slug)
        .maybeSingle();

      if (error) {
        throw error;
      }
      return data;
    },

    async listNotesByTopicId(topicId: string) {
      const { data, error } = await client
        .from("note_topics")
        .select(
          "note_id, topic_id, lesson_notes!inner(id, lesson_id, content_md, timestamp_seconds, created_at, lessons!inner(id, playlist_id, title, position))",
        )
        .eq("topic_id", topicId)
        .order("created_at", {
          ascending: true,
          referencedTable: "lesson_notes",
        });

      if (error) {
        throw error;
      }

      const notes = new Map<
        string,
        {
          id: string;
          contentMarkdown: string;
          lessonId: string;
          lessonTitle: string;
          playlistId: string;
          lessonPosition: number;
          timestampSeconds: number | null;
          createdAt: string;
        }
      >();

      for (const row of (data ?? []) as NoteTopicJoinRow[]) {
        const note = unwrapOne(row.lesson_notes);
        const lesson = note ? unwrapOne(note.lessons) : null;
        if (!note || !lesson) {
          throw new Error("Supabase returned an invalid topic note relation.");
        }

        notes.set(note.id, {
          id: note.id,
          contentMarkdown: note.content_md,
          lessonId: note.lesson_id,
          lessonTitle: lesson.title,
          playlistId: lesson.playlist_id,
          lessonPosition: lesson.position,
          timestampSeconds: note.timestamp_seconds,
          createdAt: note.created_at,
        });
      }

      return [...notes.values()].sort((left, right) => {
        if (left.lessonPosition !== right.lessonPosition) {
          return left.lessonPosition - right.lessonPosition;
        }
        if (left.timestampSeconds === null && right.timestampSeconds !== null) {
          return 1;
        }
        if (left.timestampSeconds !== null && right.timestampSeconds === null) {
          return -1;
        }
        if (
          left.timestampSeconds !== null &&
          right.timestampSeconds !== null &&
          left.timestampSeconds !== right.timestampSeconds
        ) {
          return left.timestampSeconds - right.timestampSeconds;
        }
        return left.createdAt.localeCompare(right.createdAt);
      });
    },

    async listMarkerKindsByTopicId(topicId: string) {
      const { data, error } = await client
        .from("note_topics")
        .select("marker_kind")
        .eq("topic_id", topicId);

      if (error) {
        throw error;
      }

      const markerKinds = new Set<"topic" | "mention">();
      for (const row of data ?? []) {
        if (row.marker_kind === "topic" || row.marker_kind === "mention") {
          markerKinds.add(row.marker_kind);
        }
      }
      return [...markerKinds];
    },

    async listResourcesByTopicId(topicId: string) {
      const { data, error } = await client
        .from("topic_resources")
        .select(topicResourceColumns)
        .eq("topic_id", topicId)
        .order("created_at", { ascending: false });

      if (error) {
        throw error;
      }
      return (data ?? []).map((row: TopicResourceRow) => mapTopicResource(row));
    },

    async listRelatedTopicLinks(noteIds: string[]) {
      if (noteIds.length === 0) {
        return [];
      }

      const { data, error } = await client
        .from("note_topics")
        .select("note_id, topic_id, topics!inner(slug, label)")
        .in("note_id", noteIds);

      if (error) {
        throw error;
      }

      return (data ?? []).flatMap((row: RelatedTopicJoinRow) => {
        const topic = unwrapOne(row.topics);
        return topic
          ? [{
              noteId: row.note_id,
              topicId: row.topic_id,
              slug: topic.slug,
              label: topic.label,
            }]
          : [];
      });
    },

    async findResourceByNormalizedUrl(
      topicId: string,
      urlNormalized: string,
    ) {
      const { data, error } = await client
        .from("topic_resources")
        .select(topicResourceColumns)
        .eq("topic_id", topicId)
        .eq("kind", "article_link")
        .eq("url_normalized", urlNormalized)
        .maybeSingle();

      if (error) {
        throw error;
      }
      return data ? mapTopicResource(data) : null;
    },

    async createResource(input: TopicResourceInsert) {
      const { data, error } = await client
        .from("topic_resources")
        .insert({
          topic_id: input.topicId,
          kind: input.kind,
          title: input.title,
          url: input.url,
          url_normalized: input.url,
          summary: input.summary,
          content_markdown: input.contentMarkdown,
        })
        .select(topicResourceColumns)
        .single();

      if (error) {
        throw error;
      }
      return mapTopicResource(data);
    },
  };
}
