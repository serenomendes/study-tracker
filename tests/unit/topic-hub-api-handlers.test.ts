import { afterEach, describe, expect, it, vi } from "vitest";
import { createTopicHubHandlers } from "../../src/app/api/topics/topic-hub-handlers";

vi.mock("server-only", () => ({}));

const topicId = "topic-1";
const topicSlug = "typescript";
const noteId = "note-1";
const lessonId = "lesson-1";
const otherNoteId = "note-not-linked";
const createdAt = "2026-12-31T12:00:00.000Z";

const topicRecord = {
  id: topicId,
  slug: topicSlug,
  label: "TypeScript",
  createdAt,
  internalSource: "marker-import",
};

const noteRecord = {
  id: noteId,
  topicId,
  contentMarkdown: "Generics e tipos.",
  lessonId,
  lessonTitle: "Tipos avançados",
  playlistId: "playlist-1",
  timestampSeconds: 185,
  noteTopicsRowId: "internal-note-topic-row",
};

const articleRecord = {
  id: "resource-article",
  topicId,
  kind: "article_link" as const,
  title: "Documentação oficial",
  url: "https://www.typescriptlang.org/docs",
  urlNormalized: "https://www.typescriptlang.org/docs",
  summary: null,
  contentMarkdown: null,
  createdAt,
  internalStorageColumn: "do-not-return",
};

const textRecord = {
  id: "resource-text",
  topicId,
  kind: "text_block" as const,
  title: "Resumo",
  url: null,
  urlNormalized: null,
  summary: null,
  contentMarkdown: "Tipos explícitos ajudam na manutenção.",
  createdAt,
  internalStorageColumn: "do-not-return",
};

const relatedLinks = [
  {
    noteId,
    topicId: "topic-react",
    slug: "react",
    label: "React",
  },
  {
    noteId: otherNoteId,
    topicId: "topic-python",
    slug: "python",
    label: "Python",
  },
  {
    noteId,
    topicId,
    slug: topicSlug,
    label: "TypeScript",
  },
];

function createRepository(options: {
  topicExists?: boolean;
  notes?: typeof noteRecord[];
  resources?: Array<typeof articleRecord | typeof textRecord>;
  relatedLinks?: typeof relatedLinks;
  existingResource?: typeof articleRecord | null;
  error?: Error;
} = {}) {
  return {
    findTopicBySlug: vi.fn(async () => {
      if (options.error) {
        throw options.error;
      }
      return options.topicExists === false ? null : topicRecord;
    }),
    listNotesByTopicId: vi.fn(async () => {
      if (options.error) {
        throw options.error;
      }
      return options.notes ?? [noteRecord];
    }),
    listMarkerKindsByTopicId: vi.fn(async () => []),
    listResourcesByTopicId: vi.fn(async () => {
      if (options.error) {
        throw options.error;
      }
      return options.resources ?? [articleRecord, textRecord];
    }),
    listRelatedTopicLinks: vi.fn(async () => {
      if (options.error) {
        throw options.error;
      }
      return options.relatedLinks ?? relatedLinks;
    }),
    findResourceByNormalizedUrl: vi.fn(async () => {
      if (options.error) {
        throw options.error;
      }
      return options.existingResource ?? null;
    }),
    createResource: vi.fn(async (input: {
      topicId: string;
      kind: "article_link" | "text_block";
      title: string;
      url: string | null;
      contentMarkdown: string | null;
    }) => {
      if (options.error) {
        throw options.error;
      }
      return {
        id: "resource-created",
        ...input,
        urlNormalized: input.url,
        summary: null,
        createdAt,
        internalStorageColumn: "do-not-return",
      };
    }),
  };
}

function resourceRequest(body: unknown): Request {
  return new Request(`http://localhost/api/topics/${topicSlug}/resources`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GET /api/topics/[slug]", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns topic notes, resources and only topics connected by exact note intersection", async () => {
    const repository = createRepository();
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.getTopic(topicSlug);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      topic: { slug: topicSlug, label: "TypeScript" },
      notes: [
        {
          id: noteId,
          contentMarkdown: "Generics e tipos.",
          lessonId,
          lessonTitle: "Tipos avançados",
          playlistId: "playlist-1",
          timestampSeconds: 185,
          deepLinkUrl: `/lessons/${lessonId}?t=185`,
        },
      ],
      resources: [
        {
          id: "resource-article",
          kind: "article_link",
          title: "Documentação oficial",
          url: "https://www.typescriptlang.org/docs",
          createdAt,
        },
        {
          id: "resource-text",
          kind: "text_block",
          title: "Resumo",
          contentMarkdown: "Tipos explícitos ajudam na manutenção.",
          createdAt,
        },
      ],
      relatedTopics: [{ slug: "react", label: "React" }],
    });
    expect(repository.findTopicBySlug).toHaveBeenCalledWith(topicSlug);
    expect(repository.listNotesByTopicId).toHaveBeenCalledWith(topicId);
    expect(repository.listResourcesByTopicId).toHaveBeenCalledWith(topicId);
    expect(repository.listRelatedTopicLinks).toHaveBeenCalledWith([noteId]);
  });

  it("rejects an invalid slug before repository access", async () => {
    const repository = createRepository();
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.getTopic("Not A Slug");

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_TOPIC_SLUG",
    });
    expect(repository.findTopicBySlug).not.toHaveBeenCalled();
  });

  it("returns 404 when the topic does not exist", async () => {
    const repository = createRepository({ topicExists: false });
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.getTopic(topicSlug);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "TOPIC_NOT_FOUND",
    });
  });

  it("masks internal failures without returning SQL or secret details", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = createRepository({
      error: new Error("SQL failed; SUPABASE_SECRET_KEY=topic-secret"),
    });
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.getTopic(topicSlug);
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("topic-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("topic-secret");
  });
});

describe("POST /api/topics/[slug]/resources", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes an article URL and creates the resource", async () => {
    const repository = createRepository({ resources: [] });
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.createResource(
      topicSlug,
      resourceRequest({
        kind: "article_link",
        title: "Guia",
        url: "HTTPS://Example.COM/guia?utm_source=news#intro",
      }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      item: {
        id: "resource-created",
        kind: "article_link",
        title: "Guia",
        url: "https://example.com/guia",
        createdAt,
      },
    });
    expect(repository.createResource).toHaveBeenCalledWith({
      topicId,
      kind: "article_link",
      title: "Guia",
      url: "https://example.com/guia",
      summary: null,
      contentMarkdown: null,
    });
  });

  it("creates a text block with required Markdown content", async () => {
    const repository = createRepository({ resources: [] });
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.createResource(
      topicSlug,
      resourceRequest({
        kind: "text_block",
        title: "Minha síntese",
        contentMarkdown: "Resumo do tópico.",
      }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      item: {
        id: "resource-created",
        kind: "text_block",
        title: "Minha síntese",
        contentMarkdown: "Resumo do tópico.",
      },
    });
  });

  it("returns the existing resource for a duplicate normalized URL without inserting again", async () => {
    const repository = createRepository({
      existingResource: articleRecord,
      resources: [],
    });
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.createResource(
      topicSlug,
      resourceRequest({
        kind: "article_link",
        title: "Documentação oficial",
        url: "https://www.typescriptlang.org/docs?utm_campaign=course#top",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      item: {
        id: "resource-article",
        kind: "article_link",
        title: "Documentação oficial",
        url: "https://www.typescriptlang.org/docs",
        createdAt,
      },
    });
    expect(repository.findResourceByNormalizedUrl).toHaveBeenCalledWith(
      topicId,
      "https://www.typescriptlang.org/docs",
    );
    expect(repository.createResource).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "non-HTTP URL",
      input: {
        kind: "article_link",
        title: "Unsafe",
        url: "javascript:alert(1)",
      },
    },
    {
      label: "text block without Markdown",
      input: { kind: "text_block", title: "Empty" },
    },
    {
      label: "unknown resource kind",
      input: { kind: "video_upload", title: "Unsupported" },
    },
  ])("returns 400 for $label without creating a resource", async ({ input }) => {
    const repository = createRepository();
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.createResource(
      topicSlug,
      resourceRequest(input),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_TOPIC_RESOURCE",
    });
    expect(repository.createResource).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid slug before repository access", async () => {
    const repository = createRepository();
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.createResource(
      "Bad Slug",
      resourceRequest({
        kind: "text_block",
        title: "Resumo",
        contentMarkdown: "Texto.",
      }),
    );

    expect(response.status).toBe(400);
    expect(repository.findTopicBySlug).not.toHaveBeenCalled();
    expect(repository.createResource).not.toHaveBeenCalled();
  });

  it("returns 404 when adding a resource to a missing topic", async () => {
    const repository = createRepository({ topicExists: false });
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.createResource(
      topicSlug,
      resourceRequest({
        kind: "text_block",
        title: "Resumo",
        contentMarkdown: "Texto.",
      }),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "TOPIC_NOT_FOUND",
    });
    expect(repository.createResource).not.toHaveBeenCalled();
  });

  it("masks internal failures without returning SQL or secret details", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const repository = createRepository({
      error: new Error("SQL failed; SUPABASE_SECRET_KEY=topic-resource-secret"),
    });
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.createResource(
      topicSlug,
      resourceRequest({
        kind: "text_block",
        title: "Resumo",
        contentMarkdown: "Texto.",
      }),
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("topic-resource-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain(
      "topic-resource-secret",
    );
  });
});
