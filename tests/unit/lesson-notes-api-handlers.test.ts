import { afterEach, describe, expect, it, vi } from "vitest";
import { createLessonNotesHandlers } from "../../src/app/api/lessons/notes-handlers";

vi.mock("server-only", () => ({}));

const lessonId = "00000000-0000-4000-8000-000000000001";
const noteId = "00000000-0000-4000-8000-000000000002";

const timestampedNote = {
  id: noteId,
  lessonId,
  contentMd: "Uma nota ancorada.",
  timestampSeconds: 125,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
};

type TestNote = Omit<typeof timestampedNote, "timestampSeconds"> & {
  timestampSeconds: number | null;
};

function createRepository(options: {
  lessonExists?: boolean;
  notes?: TestNote[];
  createError?: Error;
} = {}) {
  return {
    findLessonById: vi.fn(async () =>
      options.lessonExists === false ? null : { id: lessonId },
    ),
    listByLessonId: vi.fn(async () => options.notes ?? []),
    create: vi.fn(async (input: {
      lessonId: string;
      contentMd: string;
      timestampSeconds: number | null;
    }) => {
      if (options.createError) {
        throw options.createError;
      }
      return { ...timestampedNote, ...input };
    }),
    update: vi.fn(async () => timestampedNote),
    syncTopicMarkers: vi.fn(async () => {}),
    delete: vi.fn(async () => true),
  };
}

function jsonRequest(body: unknown, method = "POST"): Request {
  return new Request("http://localhost/api/notes", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("lesson notes API handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns notes sorted by timestamp, null last, then creation time", async () => {
    const repository = createRepository({
      notes: [
        { ...timestampedNote, id: "general", timestampSeconds: null },
        { ...timestampedNote, id: "later", timestampSeconds: 185 },
        { ...timestampedNote, id: "earlier", timestampSeconds: 60 },
      ],
    });
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.getLessonNotes(lessonId);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      items: [
        { ...timestampedNote, id: "earlier", timestampSeconds: 60 },
        { ...timestampedNote, id: "later", timestampSeconds: 185 },
        { ...timestampedNote, id: "general", timestampSeconds: null },
      ],
    });
  });

  it("returns 400 for invalid lesson UUID before creating a repository", async () => {
    const repository = createRepository();
    const getRepository = vi.fn(() => repository);
    const handlers = createLessonNotesHandlers(getRepository);

    const response = await handlers.getLessonNotes("bad-id");

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_LESSON_ID",
    });
    expect(getRepository).not.toHaveBeenCalled();
  });

  it("returns 404 when the lesson does not exist", async () => {
    const repository = createRepository({ lessonExists: false });
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.getLessonNotes(lessonId);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "LESSON_NOT_FOUND",
    });
    expect(repository.listByLessonId).not.toHaveBeenCalled();
  });

  it("creates a timestamped note from a valid POST body", async () => {
    const repository = createRepository();
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.createLessonNote(
      lessonId,
      jsonRequest({ contentMd: "Nova nota.", timestampSeconds: 125 }),
    );

    expect(response.status).toBe(201);
    expect(repository.create).toHaveBeenCalledWith({
      lessonId,
      contentMd: "Nova nota.",
      timestampSeconds: 125,
    });
  });

  it("creates a general note with an explicit null timestamp", async () => {
    const repository = createRepository();
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.createLessonNote(
      lessonId,
      jsonRequest({ contentMd: "Nota geral.", timestampSeconds: null }),
    );

    expect(response.status).toBe(201);
    expect(repository.create).toHaveBeenCalledWith({
      lessonId,
      contentMd: "Nota geral.",
      timestampSeconds: null,
    });
  });

  it("returns 400 for invalid note input", async () => {
    const repository = createRepository();
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.createLessonNote(
      lessonId,
      jsonRequest({ contentMd: "  ", timestampSeconds: -1 }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_NOTE_INPUT",
    });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("patches and deletes a note by id", async () => {
    const repository = createRepository();
    const handlers = createLessonNotesHandlers(() => repository);

    const patchResponse = await handlers.patchNote(
      noteId,
      jsonRequest(
        { contentMd: "Atualizada.", timestampSeconds: 185 },
        "PATCH",
      ),
    );
    const deleteResponse = await handlers.deleteNote(noteId);

    expect(patchResponse.status).toBe(200);
    expect(repository.update).toHaveBeenCalledWith(noteId, {
      contentMd: "Atualizada.",
      timestampSeconds: 185,
    });
    expect(deleteResponse.status).toBe(204);
    expect(repository.delete).toHaveBeenCalledWith(noteId);
  });

  it("masks repository failures as INTERNAL_ERROR", async () => {
    const repository = createRepository({
      createError: new Error("SUPABASE_SECRET_KEY=database-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createLessonNotesHandlers(() => repository);

    const response = await handlers.createLessonNote(
      lessonId,
      jsonRequest({ contentMd: "Nova nota.", timestampSeconds: null }),
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("database-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("database-secret");
  });
});
