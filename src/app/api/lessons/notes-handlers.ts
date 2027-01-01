import "server-only";

import { sortLessonNotes } from "../../../domain/notes/lesson-notes";
import {
  extractTopicMarkers,
  type TopicMarker,
} from "../../../domain/topics/topic-markers";
import type {
  LessonNoteDto,
  LessonNoteInput,
} from "../../../infra/supabase/lesson-notes-repository";

type LessonNotesRepository = {
  findLessonById(id: string): Promise<{ id: string } | null>;
  listByLessonId(id: string): Promise<LessonNoteDto[]>;
  create(input: LessonNoteInput & { lessonId: string }): Promise<LessonNoteDto>;
  update(
    id: string,
    input: Partial<LessonNoteInput>,
  ): Promise<LessonNoteDto | null>;
  syncTopicMarkers(noteId: string, markers: TopicMarker[]): Promise<void>;
  delete(id: string): Promise<boolean>;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function internalError(operation: string, error: unknown): Response {
  console.error(`Lesson note ${operation} failed.`, {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNoteInput(
  value: unknown,
  partial: boolean,
): Partial<LessonNoteInput> | null {
  if (!isRecord(value)) {
    return null;
  }

  const parsed: Partial<LessonNoteInput> = {};
  if ("contentMd" in value) {
    if (
      typeof value.contentMd !== "string" ||
      value.contentMd.trim().length === 0
    ) {
      return null;
    }
    parsed.contentMd = value.contentMd;
  } else if (!partial) {
    return null;
  }

  if ("timestampSeconds" in value) {
    if (
      value.timestampSeconds !== null &&
      (typeof value.timestampSeconds !== "number" ||
        !Number.isSafeInteger(value.timestampSeconds) ||
        value.timestampSeconds < 0)
    ) {
      return null;
    }
    parsed.timestampSeconds = value.timestampSeconds;
  } else if (!partial) {
    parsed.timestampSeconds = null;
  }

  if (partial && Object.keys(parsed).length === 0) {
    return null;
  }

  return parsed;
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function uniqueTopicMarkers(contentMd: string): TopicMarker[] {
  const seen = new Set<string>();
  return extractTopicMarkers(contentMd).filter((marker) => {
    const key = `${marker.kind}:${marker.slug}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function createLessonNotesHandlers(
  getRepository: () => LessonNotesRepository,
) {
  return {
    async getLessonNotes(lessonId: string): Promise<Response> {
      if (!uuidPattern.test(lessonId)) {
        return Response.json({ code: "INVALID_LESSON_ID" }, { status: 400 });
      }

      try {
        const repository = getRepository();
        const lesson = await repository.findLessonById(lessonId);
        if (!lesson) {
          return Response.json({ code: "LESSON_NOT_FOUND" }, { status: 404 });
        }

        const items = sortLessonNotes(await repository.listByLessonId(lessonId));
        return Response.json({ items });
      } catch (error) {
        return internalError("list", error);
      }
    },

    async createLessonNote(
      lessonId: string,
      request: Request,
    ): Promise<Response> {
      if (!uuidPattern.test(lessonId)) {
        return Response.json({ code: "INVALID_LESSON_ID" }, { status: 400 });
      }

      const input = parseNoteInput(await readJson(request), false);
      if (!input || input.contentMd === undefined) {
        return Response.json({ code: "INVALID_NOTE_INPUT" }, { status: 400 });
      }

      try {
        const repository = getRepository();
        const lesson = await repository.findLessonById(lessonId);
        if (!lesson) {
          return Response.json({ code: "LESSON_NOT_FOUND" }, { status: 404 });
        }

        const item = await repository.create({
          lessonId,
          contentMd: input.contentMd,
          timestampSeconds: input.timestampSeconds ?? null,
        });
        await repository.syncTopicMarkers(
          item.id,
          uniqueTopicMarkers(item.contentMd),
        );
        return Response.json({ item }, { status: 201 });
      } catch (error) {
        return internalError("create", error);
      }
    },

    async patchNote(noteId: string, request: Request): Promise<Response> {
      if (!uuidPattern.test(noteId)) {
        return Response.json({ code: "INVALID_NOTE_ID" }, { status: 400 });
      }

      const input = parseNoteInput(await readJson(request), true);
      if (!input) {
        return Response.json({ code: "INVALID_NOTE_INPUT" }, { status: 400 });
      }

      try {
        const repository = getRepository();
        const item = await repository.update(noteId, input);
        if (!item) {
          return Response.json({ code: "NOTE_NOT_FOUND" }, { status: 404 });
        }
        await repository.syncTopicMarkers(
          item.id,
          uniqueTopicMarkers(item.contentMd),
        );
        return Response.json({ item });
      } catch (error) {
        return internalError("update", error);
      }
    },

    async deleteNote(noteId: string): Promise<Response> {
      if (!uuidPattern.test(noteId)) {
        return Response.json({ code: "INVALID_NOTE_ID" }, { status: 400 });
      }

      try {
        const deleted = await getRepository().delete(noteId);
        if (!deleted) {
          return Response.json({ code: "NOTE_NOT_FOUND" }, { status: 404 });
        }
        return new Response(null, { status: 204 });
      } catch (error) {
        return internalError("delete", error);
      }
    },
  };
}
