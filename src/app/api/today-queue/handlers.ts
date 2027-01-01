import "server-only";

import type {
  TodayQueueItem,
  WeeklyGoalProgress,
} from "../../../domain/today/today-queue";

type TodayQueueData = {
  items: TodayQueueItem[];
  goalProgress: WeeklyGoalProgress | null;
};

type TodayQueueRepository = {
  getTodayQueueData(
    now: Date,
    requestedPlaylistId: string | null,
  ): Promise<TodayQueueData>;
};

function internalError(error: unknown): Response {
  console.error("Today queue request failed.", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json({ code: "INTERNAL_ERROR" }, { status: 500 });
}

export function createTodayQueueHandlers(
  getRepository: () => TodayQueueRepository,
  getNow: () => Date = () => new Date(),
) {
  return {
    async getTodayQueue(request: Request): Promise<Response> {
      try {
        const requestedPlaylistId = new URL(request.url).searchParams.get(
          "playlistId",
        );
        const data = await getRepository().getTodayQueueData(
          getNow(),
          requestedPlaylistId,
        );
        return Response.json(data);
      } catch (error) {
        return internalError(error);
      }
    },
  };
}
