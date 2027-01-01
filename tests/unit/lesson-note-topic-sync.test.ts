import { afterEach, describe, expect, it, vi } from "vitest";
import { createLessonNotesHandlers } from "../../src/app/api/lessons/notes-handlers";

vi.mock("server-only", () => ({}));

const lessonId = "00000000-0000-4000-8000-000000000001";
const noteId = "00000000-0000-4000-8000-000000000002";

const baseNote = {
  id: noteId,
  lessonId,
  contentMd: "Conteúdo anterior.",
  timestampSeconds: 30,
  createdAt: "2027-01-01T10:00:00.000Z",
  updatedAt: "2027-01-01T10:00:00.000Z",
};

function createRepository(options: {
  note?: typeof baseNote;
  syncError?: Error;
} = {}) {
  return {
    findLessonById: vi.fn(async () => ({ id: lessonId })),
    listByLessonId: vi.fn(async () => []),
    create: vi.fn(async (input: {
      lessonId: string;
      contentMd: string;
      timestampSeconds: number | null;
    }) => ({ ...baseNote, ...input })),
    update: vi.fn(async (_id: string, input: {
      contentMd?: string;
      timestampSeconds?: number | null;
    }) => ({ ...options.note ?? baseNote, ...input })),
    delete: vi.fn(async () => true),
    syncTopicMarkers: vi.fn(async () => {
      if (options.syncError) {
        throw options.syncError;
      }
    }),
  };
}

function jsonRequest(body: unknown, method = "POST"): Request {
  return new Request("http://localhost/api/notes", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("lesson note topic marker synchronization", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts and deduplicates markers on note creation", async () => {
    const repository = createRepository();
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.createLessonNote(
      lessonId,
      jsonRequest({
        contentMd:
          "Revisar #TypeScript, @React e #TypeScript. `#ignorar` https://example.com/#url aluno@example.com",
        timestampSeconds: 42,
      }),
    );

    expect(response.status).toBe(201);
    expect(repository.syncTopicMarkers).toHaveBeenCalledWith(noteId, [
      { kind: "topic", label: "TypeScript", slug: "typescript" },
      { kind: "mention", label: "React", slug: "react" },
    ]);
  });

  it("replaces previous markers when edited note content no longer contains any", async () => {
    const repository = createRepository();
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.patchNote(
      noteId,
      jsonRequest({ contentMd: "Conteúdo sem marcadores." }, "PATCH"),
    );

    expect(response.status).toBe(200);
    expect(repository.syncTopicMarkers).toHaveBeenCalledWith(noteId, []);
  });

  it("synchronizes the persisted content when a patch changes only the timestamp", async () => {
    const repository = createRepository({
      note: { ...baseNote, contentMd: "Rever #TypeScript." },
    });
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.patchNote(
      noteId,
      jsonRequest({ timestampSeconds: 90 }, "PATCH"),
    );

    expect(response.status).toBe(200);
    expect(repository.syncTopicMarkers).toHaveBeenCalledWith(noteId, [
      { kind: "topic", label: "TypeScript", slug: "typescript" },
    ]);
  });

  it("masks topic synchronization failures instead of returning success", async () => {
    const repository = createRepository({
      syncError: new Error("SUPABASE_SECRET_KEY=topic-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.createLessonNote(
      lessonId,
      jsonRequest({
        contentMd: "Nova nota com #TypeScript.",
        timestampSeconds: null,
      }),
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("topic-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("topic-secret");
  });
});
