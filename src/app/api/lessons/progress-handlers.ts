import "server-only";

import {
  transitionLessonProgress,
  type LessonProgress,
  type LessonProgressStatus,
  type LessonProgressUpdate,
} from "../../../domain/lessons/lesson-progress";

type LessonProgressRepository = {
  findLessonById(id: string): Promise<LessonProgress | null>;
  updateProgress(
    id: string,
    progress: LessonProgress,
  ): Promise<LessonProgress | null>;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isProgressStatus(value: unknown): value is LessonProgressStatus {
  return (
    value === "pending" ||
    value === "in_progress" ||
    value === "completed"
  );
}

function internalError(error: unknown): Response {
  console.error("Lesson progress update failed.", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseUpdate(value: unknown): LessonProgressUpdate | null {
  if (!isRecord(value)) {
    return null;
  }

  const update: LessonProgressUpdate = {};
  if ("status" in value) {
    if (!isProgressStatus(value.status)) {
      return null;
    }
    update.status = value.status;
  }

  if ("lastPositionSeconds" in value) {
    if (
      typeof value.lastPositionSeconds !== "number" ||
      !Number.isSafeInteger(value.lastPositionSeconds) ||
      value.lastPositionSeconds < 0
    ) {
      return null;
    }
    update.lastPositionSeconds = value.lastPositionSeconds;
  }

  return Object.keys(update).length === 0 ? null : update;
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function createLessonProgressHandlers(
  getRepository: () => LessonProgressRepository,
  getNow: () => Date = () => new Date(),
) {
  return {
    async patchProgress(lessonId: string, request: Request): Promise<Response> {
      if (!uuidPattern.test(lessonId)) {
        return Response.json({ code: "INVALID_LESSON_ID" }, { status: 400 });
      }

      const update = parseUpdate(await readJson(request));
      if (!update) {
        return Response.json({ code: "INVALID_PROGRESS_INPUT" }, { status: 400 });
      }

      try {
        const repository = getRepository();
        const current = await repository.findLessonById(lessonId);
        if (!current) {
          return Response.json({ code: "LESSON_NOT_FOUND" }, { status: 404 });
        }

        const progress = transitionLessonProgress(current, update, getNow());
        const saved = await repository.updateProgress(lessonId, progress);
        if (!saved) {
          return Response.json({ code: "LESSON_NOT_FOUND" }, { status: 404 });
        }

        return Response.json({
          lessonId: saved.id,
          status: saved.status,
          lastPositionSeconds: saved.lastPositionSeconds,
          completedAt: saved.completedAt,
        });
      } catch (error) {
        return internalError(error);
      }
    },
  };
}
