import "server-only";

import {
  normalizeResourceUrl,
  type TopicDto,
  type TopicHubDto,
  type TopicMarkerKind,
  type TopicNoteDto,
  type TopicResourceDto,
  type TopicResourceInput,
} from "../../../domain/topics/topic-markers";

type TopicRecord = {
  id: string;
  slug: string;
  label: string;
};

type TopicNoteRecord = {
  id: string;
  contentMarkdown: string;
  lessonId: string;
  lessonTitle: string;
  playlistId: string;
  timestampSeconds: number | null;
};

type TopicRelatedLinkRecord = {
  noteId: string;
  topicId: string;
  slug: string;
  label: string;
};

type TopicResourceRecord = {
  id: string;
  topicId: string;
  kind: "article_link" | "text_block";
  title: string;
  url: string | null;
  urlNormalized: string | null;
  summary: string | null;
  contentMarkdown: string | null;
  createdAt: string;
};

type TopicResourceCreateInput = {
  topicId: string;
  kind: "article_link" | "text_block";
  title: string;
  url: string | null;
  summary: string | null;
  contentMarkdown: string | null;
};

type TopicHubRepository = {
  findTopicBySlug(slug: string): Promise<TopicRecord | null>;
  listNotesByTopicId(topicId: string): Promise<TopicNoteRecord[]>;
  listMarkerKindsByTopicId(topicId: string): Promise<TopicMarkerKind[]>;
  listResourcesByTopicId(topicId: string): Promise<TopicResourceRecord[]>;
  listRelatedTopicLinks(noteIds: string[]): Promise<TopicRelatedLinkRecord[]>;
  findResourceByNormalizedUrl(
    topicId: string,
    urlNormalized: string,
  ): Promise<TopicResourceRecord | null>;
  createResource(input: TopicResourceCreateInput): Promise<TopicResourceRecord>;
};

const topicSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isValidTopicSlug(slug: string): boolean {
  return topicSlugPattern.test(slug);
}

function jsonResponse(body: object, status = 200): Response {
  return Response.json(body, { status });
}

function internalError(operation: string, error: unknown): Response {
  console.error(`Topic hub ${operation} failed.`, {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return jsonResponse({ code: "INTERNAL_ERROR" }, 500);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function parseResourceInput(value: unknown): {
  input: TopicResourceInput & { title: string };
  urlNormalized: string | null;
} | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    value.title !== undefined &&
    value.title !== null &&
    typeof value.title !== "string"
  ) {
    return null;
  }
  if (
    value.summary !== undefined &&
    value.summary !== null &&
    typeof value.summary !== "string"
  ) {
    return null;
  }

  const submittedTitle =
    typeof value.title === "string" ? value.title.trim() : "";
  const summary =
    typeof value.summary === "string" ? value.summary.trim() : "";

  if (value.kind === "article_link" && typeof value.url === "string") {
    try {
      const url = normalizeResourceUrl(value.url);
      return {
        input: {
          kind: "article_link",
          title: submittedTitle || new URL(url).hostname,
          url,
          ...(summary ? { summary } : {}),
        },
        urlNormalized: url,
      };
    } catch {
      return null;
    }
  }

  if (
    value.kind === "text_block" &&
    typeof value.contentMarkdown === "string" &&
    value.contentMarkdown.trim().length > 0
  ) {
    return {
      input: {
        kind: "text_block",
        title: submittedTitle || "Bloco de texto",
        contentMarkdown: value.contentMarkdown.trim(),
      },
      urlNormalized: null,
    };
  }

  return null;
}

function mapTopicResource(record: TopicResourceRecord): TopicResourceDto {
  if (record.kind === "article_link" && record.url !== null) {
    return {
      id: record.id,
      kind: "article_link",
      title: record.title,
      url: record.url,
      ...(record.summary ? { summary: record.summary } : {}),
      createdAt: record.createdAt,
    };
  }

  if (record.kind === "text_block" && record.contentMarkdown !== null) {
    return {
      id: record.id,
      kind: "text_block",
      title: record.title,
      contentMarkdown: record.contentMarkdown,
      createdAt: record.createdAt,
    };
  }

  throw new Error("Supabase returned an invalid topic resource.");
}

function mapTopicNote(note: TopicNoteRecord): TopicNoteDto {
  const lessonPath = `/lessons/${encodeURIComponent(note.lessonId)}`;
  return {
    id: note.id,
    contentMarkdown: note.contentMarkdown,
    lessonId: note.lessonId,
    lessonTitle: note.lessonTitle,
    playlistId: note.playlistId,
    timestampSeconds: note.timestampSeconds,
    deepLinkUrl:
      note.timestampSeconds !== null && note.timestampSeconds > 0
        ? `${lessonPath}?t=${note.timestampSeconds}`
        : lessonPath,
  };
}

function mapTopic(
  topic: Pick<TopicRecord, "slug" | "label">,
  markerKinds: TopicMarkerKind[],
): TopicDto {
  const uniqueKinds = new Set(markerKinds);
  const [markerType] = uniqueKinds;
  return {
    slug: topic.slug,
    label: topic.label,
    ...(uniqueKinds.size === 1 && markerType ? { markerType } : {}),
  };
}

function mapRelatedTopics(
  currentTopicId: string,
  noteIds: string[],
  links: TopicRelatedLinkRecord[],
): TopicDto[] {
  const currentNoteIds = new Set(noteIds);
  const related = new Map<string, TopicDto>();

  for (const link of links) {
    if (
      currentNoteIds.has(link.noteId) &&
      link.topicId !== currentTopicId &&
      !related.has(link.topicId)
    ) {
      related.set(link.topicId, { slug: link.slug, label: link.label });
    }
  }

  return [...related.values()].sort((left, right) =>
    left.slug.localeCompare(right.slug),
  );
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

export function createTopicHubHandlers(
  getRepository: () => TopicHubRepository,
) {
  return {
    async getTopic(slug: string): Promise<Response> {
      if (!isValidTopicSlug(slug)) {
        return jsonResponse({ code: "INVALID_TOPIC_SLUG" }, 400);
      }

      try {
        const repository = getRepository();
        const topic = await repository.findTopicBySlug(slug);
        if (!topic) {
          return jsonResponse({ code: "TOPIC_NOT_FOUND" }, 404);
        }

        const notes = await repository.listNotesByTopicId(topic.id);
        const noteIds = notes.map((note) => note.id);
        const [markerKinds, resources, relatedLinks] = await Promise.all([
          repository.listMarkerKindsByTopicId(topic.id),
          repository.listResourcesByTopicId(topic.id),
          repository.listRelatedTopicLinks(noteIds),
        ]);
        const body: TopicHubDto = {
          topic: mapTopic(topic, markerKinds),
          notes: notes.map(mapTopicNote),
          resources: resources.map(mapTopicResource),
          relatedTopics: mapRelatedTopics(topic.id, noteIds, relatedLinks),
        };
        return jsonResponse(body);
      } catch (error) {
        return internalError("read", error);
      }
    },

    async createResource(slug: string, request: Request): Promise<Response> {
      if (!isValidTopicSlug(slug)) {
        return jsonResponse({ code: "INVALID_TOPIC_SLUG" }, 400);
      }

      const parsed = parseResourceInput(await readJson(request));
      if (!parsed) {
        return jsonResponse({ code: "INVALID_TOPIC_RESOURCE" }, 400);
      }

      try {
        const repository = getRepository();
        const topic = await repository.findTopicBySlug(slug);
        if (!topic) {
          return jsonResponse({ code: "TOPIC_NOT_FOUND" }, 404);
        }

        if (parsed.urlNormalized !== null) {
          const existing = await repository.findResourceByNormalizedUrl(
            topic.id,
            parsed.urlNormalized,
          );
          if (existing) {
            return jsonResponse({ item: mapTopicResource(existing) });
          }
        }

        const input: TopicResourceCreateInput =
          parsed.input.kind === "article_link"
            ? {
                topicId: topic.id,
                kind: parsed.input.kind,
                title: parsed.input.title,
                url: parsed.input.url,
                summary: parsed.input.summary ?? null,
                contentMarkdown: null,
              }
            : {
                topicId: topic.id,
                kind: parsed.input.kind,
                title: parsed.input.title,
                url: null,
                summary: null,
                contentMarkdown: parsed.input.contentMarkdown,
              };

        try {
          const item = await repository.createResource(input);
          return jsonResponse({ item: mapTopicResource(item) }, 201);
        } catch (error) {
          if (parsed.urlNormalized === null || !isUniqueViolation(error)) {
            throw error;
          }

          const existing = await repository.findResourceByNormalizedUrl(
            topic.id,
            parsed.urlNormalized,
          );
          if (!existing) {
            throw error;
          }
          return jsonResponse({ item: mapTopicResource(existing) });
        }
      } catch (error) {
        return internalError("resource creation", error);
      }
    },
  };
}
