import { afterEach, describe, expect, it, vi } from "vitest";
import { createLessonProgressReadHandlers } from "../../src/app/api/lessons/progress-read-handlers";

vi.mock("server-only", () => ({}));

const lessonId = "00000000-0000-4000-8000-000000000001";

const progress = {
  id: lessonId,
  status: "in_progress" as const,
  lastPositionSeconds: 75,
  durationSeconds: 642,
  completedAt: null,
};

function createRepository(options: {
  lesson?: typeof progress | null;
  readError?: Error;
} = {}) {
  return {
    findLessonById: vi.fn(async () => {
      if (options.readError) {
        throw options.readError;
      }
      return options.lesson === undefined ? progress : options.lesson;
    }),
  };
}

describe("lesson progress read handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns persisted status and resume position", async () => {
    const repository = createRepository();
    const handlers = createLessonProgressReadHandlers(() => repository);

    const response = await handlers.getProgress(lessonId);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      lessonId,
      status: "in_progress",
      lastPositionSeconds: 75,
      completedAt: null,
    });
  });

  it("returns 400 for an invalid lesson id before accessing the repository", async () => {
    const repository = createRepository();
    const getRepository = vi.fn(() => repository);
    const handlers = createLessonProgressReadHandlers(getRepository);

    const response = await handlers.getProgress("invalid-id");

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_LESSON_ID",
    });
    expect(getRepository).not.toHaveBeenCalled();
  });

  it("returns 404 when the lesson does not exist", async () => {
    const repository = createRepository({ lesson: null });
    const handlers = createLessonProgressReadHandlers(() => repository);

    const response = await handlers.getProgress(lessonId);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "LESSON_NOT_FOUND",
    });
  });

  it("masks repository errors as INTERNAL_ERROR", async () => {
    const repository = createRepository({
      readError: new Error("SQL: SUPABASE_SECRET_KEY=progress-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createLessonProgressReadHandlers(() => repository);

    const response = await handlers.getProgress(lessonId);
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("progress-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("progress-secret");
  });
});
