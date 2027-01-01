import "server-only";

import {
  isValidStudySessionDuration,
  transitionLessonProgress,
  type LessonProgress,
} from "../../../domain/lessons/lesson-progress";
import type {
  StudySessionDto,
  StudySessionInput,
} from "../../../infra/supabase/lesson-progress-repository";

type StudySessionRepository = {
  findLessonById(id: string): Promise<LessonProgress | null>;
  updateProgress(
    id: string,
    progress: LessonProgress,
  ): Promise<LessonProgress | null>;
  createSession(input: StudySessionInput): Promise<StudySessionDto>;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function internalError(error: unknown): Response {
  console.error("Study session creation failed.", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTimestamp(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseSessionInput(
  value: unknown,
  now: Date,
): StudySessionInput | null {
  if (
    !isRecord(value) ||
    typeof value.lessonId !== "string" ||
    !uuidPattern.test(value.lessonId) ||
    typeof value.durationSeconds !== "number" ||
    !isValidStudySessionDuration(value.durationSeconds)
  ) {
    return null;
  }

  const startedAt =
    value.startedAt === undefined
      ? now.toISOString()
      : parseTimestamp(value.startedAt);
  const endedAt = parseTimestamp(value.endedAt);
  if (startedAt === undefined || startedAt === null || endedAt === null) {
    return null;
  }

  return {
    lessonId: value.lessonId,
    durationSeconds: value.durationSeconds,
    startedAt,
    ...(endedAt === undefined ? {} : { endedAt }),
  };
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function createStudySessionHandlers(
  getRepository: () => StudySessionRepository,
  getNow: () => Date = () => new Date(),
) {
  return {
    async createSession(request: Request): Promise<Response> {
      const input = parseSessionInput(await readJson(request), getNow());
      if (!input) {
        return Response.json({ code: "INVALID_SESSION_INPUT" }, { status: 400 });
      }

      try {
        const repository = getRepository();
        const lesson = await repository.findLessonById(input.lessonId);
        if (!lesson) {
          return Response.json({ code: "LESSON_NOT_FOUND" }, { status: 404 });
        }

        if (lesson.status === "pending") {
          const progress = transitionLessonProgress(
            lesson,
            { status: "in_progress" },
            getNow(),
          );
          const updated = await repository.updateProgress(
            input.lessonId,
            progress,
          );
          if (!updated) {
            return Response.json(
              { code: "LESSON_NOT_FOUND" },
              { status: 404 },
            );
          }
        }

        const session = await repository.createSession(input);
        return Response.json(
          {
            id: session.id,
            lessonId: session.lessonId,
            durationSeconds: session.durationSeconds,
            startedAt: session.startedAt,
          },
          { status: 201 },
        );
      } catch (error) {
        return internalError(error);
      }
    },
  };
}
