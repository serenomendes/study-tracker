import { describe, expect, it } from "vitest";

const lessonId = "00000000-0000-4000-8000-000000000003";

describe("lesson deep-link route", () => {
  it("passes the route lesson id into the workspace shell", async () => {
    const { default: LessonPage } = await import(
      "../../src/app/lessons/[id]/page"
    );

    const page = await LessonPage({
      params: Promise.resolve({ id: lessonId }),
    });

    expect(page.props.initialLessonId).toBe(lessonId);
  });
});
