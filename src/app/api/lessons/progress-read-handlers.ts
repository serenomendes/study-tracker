import "server-only";

import type {
  LessonProgress,
  LessonProgressStatus,
} from "../../../domain/lessons/lesson-progress";

type LessonProgressRepository = {
  findLessonById(id: string): Promise<LessonProgress | null>;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isProgressStatus(value: string): value is LessonProgressStatus {
  return value === "pending" || value === "in_progress" || value === "completed";
}

function internalError(error: unknown): Response {
  console.error("Lesson progress read failed.", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

export function createLessonProgressReadHandlers(
  getRepository: () => LessonProgressRepository,
) {
  return {
    async getProgress(lessonId: string): Promise<Response> {
      if (!uuidPattern.test(lessonId)) {
        return Response.json({ code: "INVALID_LESSON_ID" }, { status: 400 });
      }

      try {
        const lesson = await getRepository().findLessonById(lessonId);
        if (!lesson) {
          return Response.json({ code: "LESSON_NOT_FOUND" }, { status: 404 });
        }
        if (
          !isProgressStatus(lesson.status) ||
          !Number.isSafeInteger(lesson.lastPositionSeconds) ||
          lesson.lastPositionSeconds < 0
        ) {
          throw new Error("Repository returned invalid lesson progress.");
        }

        return Response.json({
          lessonId: lesson.id,
          status: lesson.status,
          lastPositionSeconds: lesson.lastPositionSeconds,
          completedAt: lesson.completedAt,
        });
      } catch (error) {
        return internalError(error);
      }
    },
  };
}
