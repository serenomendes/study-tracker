import { describe, expect, it, vi } from "vitest";
import { createTopicHubHandlers } from "../../src/app/api/topics/topic-hub-handlers";

vi.mock("server-only", () => ({}));

const createdAt = "2026-12-31T12:00:00.000Z";

function makeRepository(markerKinds: Array<"topic" | "mention"> = ["topic"]) {
  return {
    findTopicBySlug: vi.fn(async () => ({
      id: "topic-1",
      slug: "typescript",
      label: "TypeScript",
    })),
    listNotesByTopicId: vi.fn(async () => []),
    listResourcesByTopicId: vi.fn(async () => []),
    listRelatedTopicLinks: vi.fn(async () => []),
    listMarkerKindsByTopicId: vi.fn(async () => markerKinds),
    findResourceByNormalizedUrl: vi.fn(async () => null),
    createResource: vi.fn(async (input: {
      topicId: string;
      kind: "article_link" | "text_block";
      title: string;
      url: string | null;
      urlNormalized?: string | null;
      summary?: string | null;
      contentMarkdown: string | null;
    }) => ({
      id: "resource-1",
      topicId: input.topicId,
      kind: input.kind,
      title: input.title,
      url: input.url,
      urlNormalized: input.urlNormalized ?? input.url,
      summary: input.summary ?? null,
      contentMarkdown: input.contentMarkdown,
      createdAt,
    })),
  };
}

describe("F4 public resource and marker contract", () => {
  it("exposes the single marker type associated with the topic", async () => {
    const repository = makeRepository(["mention"]);
    const handlers = createTopicHubHandlers(() => repository);

    const response = await handlers.getTopic("typescript");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      topic: {
        slug: "typescript",
        label: "TypeScript",
        markerType: "mention",
      },
    });
    expect(repository.listMarkerKindsByTopicId).toHaveBeenCalledWith("topic-1");
  });

  it("accepts an article link with omitted title and persists its optional summary", async () => {
    const repository = makeRepository([]);
    const handlers = createTopicHubHandlers(() => repository);
    const request = new Request(
      "http://localhost/api/topics/typescript/resources",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "article_link",
          url: "https://example.com/guide",
          summary: "Uma observação curta.",
        }),
      },
    );

    const response = await handlers.createResource("typescript", request);

    expect(response.status).toBe(201);
    expect(repository.createResource).toHaveBeenCalledWith(
      expect.objectContaining({
        topicId: "topic-1",
        kind: "article_link",
        url: "https://example.com/guide",
        summary: "Uma observação curta.",
      }),
    );
    await expect(response.json()).resolves.toMatchObject({
      item: {
        kind: "article_link",
        title: expect.any(String),
        summary: "Uma observação curta.",
      },
    });
  });
});
