import { afterEach, describe, expect, it, vi } from "vitest";
import { createLessonProgressHandlers } from "../../src/app/api/lessons/progress-handlers";
import { createStudySessionHandlers } from "../../src/app/api/study-sessions/handlers";

vi.mock("server-only", () => ({}));

const lessonId = "00000000-0000-4000-8000-000000000001";
const startedAt = "2026-12-31T15:00:00.000Z";
const completedAt = "2026-12-31T15:18:45.123Z";

type LessonProgressRecord = {
  id: string;
  status: "pending" | "in_progress" | "completed";
  lastPositionSeconds: number;
  durationSeconds: number | null;
  completedAt: string | null;
};

function createProgressRepository(options: {
  lesson?: LessonProgressRecord | null;
  updateError?: Error;
} = {}) {
  const lesson = options.lesson === undefined
    ? {
        id: lessonId,
        status: "pending" as const,
        lastPositionSeconds: 0,
        durationSeconds: 100,
        completedAt: null,
      }
    : options.lesson;

  return {
    findLessonById: vi.fn(async () => lesson),
    updateProgress: vi.fn(
      async (
        id: string,
        update: Partial<LessonProgressRecord>,
      ): Promise<LessonProgressRecord> => {
        if (options.updateError) {
          throw options.updateError;
        }
        const status = update.status ?? lesson?.status ?? "pending";
        return {
          ...(lesson ?? {
            id,
            status: "pending" as const,
            lastPositionSeconds: 0,
            durationSeconds: null,
            completedAt: null,
          }),
          ...update,
          id,
          status,
          completedAt:
            update.completedAt !== undefined
              ? update.completedAt
              : status === "completed"
                ? completedAt
                : update.status
                  ? null
                  : (lesson?.completedAt ?? null),
        };
      },
    ),
  };
}

function createSessionRepository(options: {
  lessonExists?: boolean;
  lessonStatus?: LessonProgressRecord["status"];
  createError?: Error;
} = {}) {
  return {
    findLessonById: vi.fn(async () =>
      options.lessonExists === false
        ? null
        : {
            id: lessonId,
            status: options.lessonStatus ?? "pending",
            lastPositionSeconds: 0,
            durationSeconds: 900,
            completedAt: null,
          },
    ),
    updateProgress: vi.fn(async () => ({
      id: lessonId,
      status: "in_progress" as const,
      lastPositionSeconds: 0,
      durationSeconds: 900,
      completedAt: null,
    })),
    createSession: vi.fn(
      async (input: {
        lessonId: string;
        durationSeconds: number;
        startedAt: string;
        endedAt?: string;
      }) => {
        if (options.createError) {
          throw options.createError;
        }
        return {
          id: "00000000-0000-4000-8000-000000000002",
          ...input,
        };
      },
    ),
  };
}

function jsonRequest(
  body: unknown,
  method: "PATCH" | "POST",
): Request {
  return new Request("http://localhost/api/f1", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("lesson progress API handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("patches position partially, caps it to duration, and starts pending lessons", async () => {
    const repository = createProgressRepository();
    const handlers = createLessonProgressHandlers(() => repository);

    const response = await handlers.patchProgress(
      lessonId,
      jsonRequest({ lastPositionSeconds: 150 }, "PATCH"),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      lessonId,
      status: "in_progress",
      lastPositionSeconds: 100,
      completedAt: null,
    });
  });

  it("patches status partially and returns completedAt in ISO UTC", async () => {
    const repository = createProgressRepository();
    const handlers = createLessonProgressHandlers(() => repository);

    const response = await handlers.patchProgress(
      lessonId,
      jsonRequest({ status: "completed" }, "PATCH"),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      lessonId,
      status: "completed",
      lastPositionSeconds: 0,
    });
    expect(Date.parse(body.completedAt)).not.toBeNaN();
    expect(body.completedAt).toMatch(/Z$/);
  });

  it.each([
    { status: "paused" },
    { lastPositionSeconds: -1 },
    { lastPositionSeconds: 1.5 },
    {},
  ])("returns 400 for invalid PATCH payloads", async (payload) => {
    const repository = createProgressRepository();
    const handlers = createLessonProgressHandlers(() => repository);

    const response = await handlers.patchProgress(
      lessonId,
      jsonRequest(payload, "PATCH"),
    );

    expect(response.status).toBe(400);
    expect(repository.updateProgress).not.toHaveBeenCalled();
  });

  it("returns 404 when the lesson does not exist", async () => {
    const repository = createProgressRepository({ lesson: null });
    const handlers = createLessonProgressHandlers(() => repository);

    const response = await handlers.patchProgress(
      lessonId,
      jsonRequest({ status: "completed" }, "PATCH"),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "LESSON_NOT_FOUND",
    });
  });

  it("masks progress repository errors as INTERNAL_ERROR", async () => {
    const repository = createProgressRepository({
      updateError: new Error("SQL: SUPABASE_SECRET_KEY=progress-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createLessonProgressHandlers(() => repository);

    const response = await handlers.patchProgress(
      lessonId,
      jsonRequest({ status: "completed" }, "PATCH"),
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("progress-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("progress-secret");
  });
});

describe("study session API handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a valid session and moves the lesson to in_progress", async () => {
    const repository = createSessionRepository();
    const handlers = createStudySessionHandlers(() => repository);

    const response = await handlers.createSession(
      jsonRequest(
        { lessonId, durationSeconds: 0, startedAt },
        "POST",
      ),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      id: expect.any(String),
      lessonId,
      durationSeconds: 0,
      startedAt,
    });
    expect(repository.updateProgress).toHaveBeenCalledWith(
      lessonId,
      expect.objectContaining({ status: "in_progress" }),
    );
    expect(repository.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        lessonId,
        durationSeconds: 0,
        startedAt,
      }),
    );
  });

  it.each([-1, 1.5])(
    "returns 400 for invalid session duration %s",
    async (durationSeconds) => {
      const repository = createSessionRepository();
      const handlers = createStudySessionHandlers(() => repository);

      const response = await handlers.createSession(
        jsonRequest({ lessonId, durationSeconds, startedAt }, "POST"),
      );

      expect(response.status).toBe(400);
      expect(repository.createSession).not.toHaveBeenCalled();
    },
  );

  it("returns 404 when the session lesson does not exist", async () => {
    const repository = createSessionRepository({ lessonExists: false });
    const handlers = createStudySessionHandlers(() => repository);

    const response = await handlers.createSession(
      jsonRequest({ lessonId, durationSeconds: 120, startedAt }, "POST"),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "LESSON_NOT_FOUND",
    });
    expect(repository.createSession).not.toHaveBeenCalled();
  });

  it("masks study session repository errors as INTERNAL_ERROR", async () => {
    const repository = createSessionRepository({
      createError: new Error("SQL: SUPABASE_SECRET_KEY=session-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createStudySessionHandlers(() => repository);

    const response = await handlers.createSession(
      jsonRequest({ lessonId, durationSeconds: 120, startedAt }, "POST"),
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("session-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain("session-secret");
  });
});
