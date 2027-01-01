import { afterEach, describe, expect, it, vi } from "vitest";
import { createTodayQueueHandlers } from "../../src/app/api/today-queue/handlers";
import { createWeeklyGoalHandlers } from "../../src/app/api/weekly-goal/handlers";

vi.mock("server-only", () => ({}));

const now = new Date("2026-12-31T12:00:00.000Z");
const goal = {
  dailyTargetMinutes: 30,
  weeklyTargetMinutes: 180,
};
const goalProgress = {
  ...goal,
  todayMinutes: 15,
  weekMinutes: 90,
};
const queueItem = {
  lessonId: "00000000-0000-4000-8000-000000000010",
  playlistId: "00000000-0000-4000-8000-000000000001",
  title: "Aula para retomar",
  progressStatus: "in_progress" as const,
  lastPositionSeconds: 185,
  reason: "resume" as const,
  deepLinkUrl: "/lessons/00000000-0000-4000-8000-000000000010?t=185",
};

function createTodayQueueRepository(
  options: {
    items?: typeof queueItem[];
    goalProgress?: typeof goalProgress;
    error?: Error;
  } = {},
) {
  return {
    getTodayQueueData: vi.fn(async () => {
      if (options.error) {
        throw options.error;
      }
      return {
        items: options.items ?? [queueItem],
        goalProgress: options.goalProgress ?? goalProgress,
      };
    }),
  };
}

function createWeeklyGoalRepository(
  options: {
    goal?: typeof goal;
    progress?: typeof goalProgress;
    error?: Error;
  } = {},
) {
  return {
    getWeeklyGoalData: vi.fn(async () => {
      if (options.error) {
        throw options.error;
      }
      return {
        goal: options.goal ?? goal,
        progress: options.progress ?? goalProgress,
      };
    }),
    saveWeeklyGoal: vi.fn(async (nextGoal: typeof goal) => {
      if (options.error) {
        throw options.error;
      }
      return {
        goal: nextGoal,
        progress: { ...nextGoal, todayMinutes: 15, weekMinutes: 90 },
      };
    }),
  };
}

describe("today queue API handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns queue items and current goal progress", async () => {
    const repository = createTodayQueueRepository();
    const handlers = createTodayQueueHandlers(() => repository, () => now);

    const response = await handlers.getTodayQueue(
      new Request("http://localhost/api/today-queue"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      items: [queueItem],
      goalProgress,
    });
    expect(repository.getTodayQueueData).toHaveBeenCalledWith(now, null);
  });

  it("returns an empty queue without converting it to an error", async () => {
    const repository = createTodayQueueRepository({ items: [] });
    const handlers = createTodayQueueHandlers(() => repository, () => now);

    const response = await handlers.getTodayQueue(
      new Request("http://localhost/api/today-queue"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      items: [],
      goalProgress,
    });
  });

  it("passes a requested playlist id to the repository for existence validation", async () => {
    const repository = createTodayQueueRepository();
    const handlers = createTodayQueueHandlers(() => repository, () => now);
    const playlistId = "00000000-0000-4000-8000-000000000001";

    const response = await handlers.getTodayQueue(
      new Request(
        `http://localhost/api/today-queue?playlistId=${playlistId}`,
      ),
    );

    expect(response.status).toBe(200);
    expect(repository.getTodayQueueData).toHaveBeenCalledWith(now, playlistId);
  });

  it("masks today-queue repository errors", async () => {
    const repository = createTodayQueueRepository({
      error: new Error("SQL: SUPABASE_SECRET_KEY=today-queue-secret"),
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createTodayQueueHandlers(() => repository, () => now);

    const response = await handlers.getTodayQueue(
      new Request("http://localhost/api/today-queue"),
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe('{"code":"INTERNAL_ERROR"}');
    expect(body).not.toContain("today-queue-secret");
    expect(JSON.stringify(logError.mock.calls)).not.toContain(
      "today-queue-secret",
    );
  });
});

describe("weekly goal API handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the configured goal and aggregated minutes", async () => {
    const repository = createWeeklyGoalRepository();
    const handlers = createWeeklyGoalHandlers(() => repository, () => now);

    const response = await handlers.getWeeklyGoal();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ goal, progress: goalProgress });
  });

  it("updates the weekly and daily targets", async () => {
    const repository = createWeeklyGoalRepository();
    const handlers = createWeeklyGoalHandlers(() => repository, () => now);
    const nextGoal = {
      dailyTargetMinutes: 45,
      weeklyTargetMinutes: 240,
    };

    const response = await handlers.putWeeklyGoal(
      new Request("http://localhost/api/weekly-goal", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(nextGoal),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      goal: nextGoal,
      progress: { ...nextGoal, todayMinutes: 15, weekMinutes: 90 },
    });
    expect(repository.saveWeeklyGoal).toHaveBeenCalledWith(nextGoal);
  });

  it.each([
    { dailyTargetMinutes: 0, weeklyTargetMinutes: 120 },
    { dailyTargetMinutes: 30, weeklyTargetMinutes: -1 },
    { dailyTargetMinutes: 1.5, weeklyTargetMinutes: 120 },
    { dailyTargetMinutes: 30, weeklyTargetMinutes: "120" },
  ])("rejects invalid goal targets before saving: %o", async (input) => {
    const repository = createWeeklyGoalRepository();
    const handlers = createWeeklyGoalHandlers(() => repository, () => now);

    const response = await handlers.putWeeklyGoal(
      new Request("http://localhost/api/weekly-goal", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      }),
    );

    expect(response.status).toBe(400);
    expect(repository.saveWeeklyGoal).not.toHaveBeenCalled();
  });

  it.each(["get", "put"] as const)(
    "masks %s repository errors without exposing secrets",
    async (method) => {
      const repository = createWeeklyGoalRepository({
        error: new Error("SQL: SUPABASE_SECRET_KEY=weekly-goal-secret"),
      });
      const logError = vi.spyOn(console, "error").mockImplementation(() => {});
      const handlers = createWeeklyGoalHandlers(() => repository, () => now);
      const response =
        method === "get"
          ? await handlers.getWeeklyGoal()
          : await handlers.putWeeklyGoal(
              new Request("http://localhost/api/weekly-goal", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(goal),
              }),
            );
      const body = await response.text();

      expect(response.status).toBe(500);
      expect(body).toBe('{"code":"INTERNAL_ERROR"}');
      expect(body).not.toContain("weekly-goal-secret");
      expect(JSON.stringify(logError.mock.calls)).not.toContain(
        "weekly-goal-secret",
      );
    },
  );
});
