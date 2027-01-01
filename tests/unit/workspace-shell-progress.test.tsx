// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import WorkspaceShell from "../../src/components/workspace/workspace-shell";

const playerSync = vi.hoisted(() => {
  const state = {
    activeNoteId: null as string | null,
    currentTimeSeconds: 0,
    isPlaying: false,
    playerError: null as "embed_blocked" | "api_unavailable" | null,
  };
  return {
    ...state,
    state,
    options: [] as Array<{
      videoId: string | null;
      initialSeekSeconds?: number | null;
    }>,
    pauseAndCaptureTimestamp: vi.fn(() => state.currentTimeSeconds),
    seekTo: vi.fn(),
    play: vi.fn(),
  };
});

vi.mock("../../src/components/use-youtube-player-sync", () => ({
  useYouTubePlayerSync: (options: {
    videoId: string | null;
    initialSeekSeconds?: number | null;
  }) => {
    playerSync.options.push(options);
    return {
      containerRef: { current: null },
      activeNoteId: playerSync.state.activeNoteId,
      currentTimeSeconds: playerSync.state.currentTimeSeconds,
      isPlaying: playerSync.state.isPlaying,
      isReady: true,
      playerError: playerSync.state.playerError,
      pauseAndCaptureTimestamp: playerSync.pauseAndCaptureTimestamp,
      seekTo: playerSync.seekTo,
      play: playerSync.play,
    };
  },
}));

const playlist = {
  id: "00000000-0000-4000-8000-000000000001",
  youtubePlaylistId: "PL987",
  title: "Curso de biologia",
  channelTitle: null,
  lessonCount: 2,
  createdAt: "2026-03-01T10:00:00.000Z",
};

const lessons = [
  {
    id: "00000000-0000-4000-8000-000000000002",
    youtubeVideoId: "video001",
    title: "Introdução",
    position: 0,
    durationSeconds: 642,
    status: "available",
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    youtubeVideoId: "video003",
    title: "Membrana plasmática",
    position: 2,
    durationSeconds: 3661,
    status: "available",
  },
];

type ProgressStatus = "pending" | "in_progress" | "completed";
type LessonProgressDto = {
  lessonId: string;
  status: ProgressStatus;
  lastPositionSeconds: number;
  completedAt: string | null;
};

const defaultProgress: LessonProgressDto = {
  lessonId: lessons[0].id,
  status: "pending",
  lastPositionSeconds: 0,
  completedAt: null,
};

type WorkspaceFetchOptions = {
  initialProgress?: Partial<LessonProgressDto>;
  progressGetStatuses?: number[];
  progressPatchStatus?: number;
  sessionStatus?: number;
};

function installFetch(
  implementation: (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => Promise<Response>,
) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function installWorkspaceFetch(options: WorkspaceFetchOptions = {}) {
  const progress: LessonProgressDto = {
    ...defaultProgress,
    ...options.initialProgress,
  };
  let progressGetIndex = 0;

  const fetchMock = installFetch(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    if (url === "/api/playlists") {
      return Response.json({ playlists: [playlist] });
    }
    if (url === `/api/playlists/${playlist.id}/lessons`) {
      return Response.json({
        playlist: {
          id: playlist.id,
          youtubePlaylistId: playlist.youtubePlaylistId,
          title: playlist.title,
          channelTitle: null,
        },
        lessons,
      });
    }
    if (url.endsWith("/notes") && method === "GET") {
      return Response.json({ items: [] });
    }
    if (url.endsWith("/progress") && method === "GET") {
      const status = options.progressGetStatuses?.[progressGetIndex++] ?? 200;
      if (status !== 200) {
        return Response.json(
          { code: "INTERNAL_ERROR", message: "SUPABASE_SECRET_KEY=hidden" },
          { status },
        );
      }
      const lessonId = url.split("/").at(-2) ?? progress.lessonId;
      return Response.json({ ...progress, lessonId });
    }
    if (url.endsWith("/progress") && method === "PATCH") {
      if (options.progressPatchStatus && options.progressPatchStatus !== 200) {
        return Response.json(
          { code: "INTERNAL_ERROR", message: "SQL details hidden" },
          { status: options.progressPatchStatus },
        );
      }
      const body = JSON.parse(String(init?.body)) as {
        status?: ProgressStatus;
        lastPositionSeconds?: number;
      };
      if (body.status !== undefined) {
        progress.status = body.status;
        progress.completedAt =
          body.status === "completed" ? "2026-12-31T12:00:00.000Z" : null;
      }
      if (body.lastPositionSeconds !== undefined) {
        progress.lastPositionSeconds = body.lastPositionSeconds;
        if (progress.status === "pending" && body.lastPositionSeconds > 0) {
          progress.status = "in_progress";
        }
      }
      return Response.json(progress);
    }
    if (url === "/api/study-sessions" && method === "POST") {
      if (options.sessionStatus && options.sessionStatus !== 201) {
        return Response.json(
          { code: "INTERNAL_ERROR", message: "SQL details hidden" },
          { status: options.sessionStatus },
        );
      }
      if (progress.status === "pending") {
        progress.status = "in_progress";
        progress.completedAt = null;
      }
      return Response.json(
        {
          id: "00000000-0000-4000-8000-000000000004",
          ...JSON.parse(String(init?.body)),
        },
        { status: 201 },
      );
    }

    throw new Error(`Unexpected request: ${method} ${url}`);
  });

  return fetchMock;
}

async function selectLesson(index = 0) {
  await screen.findByRole("button", { name: /Curso de biologia/ });
  fireEvent.click(screen.getByRole("button", { name: /Curso de biologia/ }));
  const lesson = lessons[index];
  if (!lesson) {
    throw new Error(`Missing lesson fixture at index ${index}`);
  }
  fireEvent.click(
    await screen.findByRole("button", {
      name: new RegExp(
        `${index === 0 ? "01 Introdução 10:42" : "03 Membrana plasmática 01:01:01"}`,
      ),
    }),
  );
  await screen.findByRole("heading", { name: lesson.title });
}

function callsFor(
  fetchMock: ReturnType<typeof installFetch>,
  url: string,
  method: string,
) {
  return fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input) === url && (init?.method ?? "GET") === method,
  );
}

function callBody(call: ReturnType<typeof callsFor>[number]) {
  return call[1]?.body ? JSON.parse(String(call[1].body)) : null;
}

beforeEach(() => {
  playerSync.state.activeNoteId = null;
  playerSync.state.currentTimeSeconds = 0;
  playerSync.state.isPlaying = false;
  playerSync.state.playerError = null;
  playerSync.options.length = 0;
  playerSync.pauseAndCaptureTimestamp.mockReset();
  playerSync.pauseAndCaptureTimestamp.mockReturnValue(0);
  playerSync.seekTo.mockReset();
  playerSync.play.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("workspace lesson progress and study sessions", () => {
  it("renders the persisted status in the lesson column and Canvas", async () => {
    installWorkspaceFetch({
      initialProgress: {
        status: "in_progress",
        lastPositionSeconds: 95,
      },
    });
    render(<WorkspaceShell />);
    await selectLesson();

    await screen.findByRole("combobox", { name: "Status da aula" });
    expect(screen.getAllByText("Em andamento").length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it("gives a valid ?t= deep link priority over saved progress", async () => {
    window.history.replaceState({}, "", "/?t=185");
    installWorkspaceFetch({
      initialProgress: { lastPositionSeconds: 75 },
    });
    render(<WorkspaceShell />);
    await selectLesson();

    await waitFor(() => {
      expect(
        playerSync.options.some(
          (options) =>
            options.videoId === lessons[0].youtubeVideoId &&
            options.initialSeekSeconds === 185,
        ),
      ).toBe(true);
    });
  });

  it("resumes from lastPositionSeconds when there is no deep link", async () => {
    installWorkspaceFetch({
      initialProgress: { lastPositionSeconds: 75 },
    });
    render(<WorkspaceShell />);
    await selectLesson();

    await waitFor(() => {
      expect(
        playerSync.options.some(
          (options) =>
            options.videoId === lessons[0].youtubeVideoId &&
            options.initialSeekSeconds === 75,
        ),
      ).toBe(true);
    });
  });

  it("marks a lesson completed and reopens it with completedAt cleared", async () => {
    const fetchMock = installWorkspaceFetch();
    render(<WorkspaceShell />);
    await selectLesson();

    const statusSelect = await screen.findByRole("combobox", {
      name: "Status da aula",
    });
    fireEvent.change(statusSelect, { target: { value: "completed" } });

    await waitFor(() => {
      expect(callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "PATCH")
        .map(callBody)).toContainEqual({ status: "completed" });
      expect(screen.getAllByText("Concluída").length).toBeGreaterThan(0);
    });

    fireEvent.change(statusSelect, { target: { value: "in_progress" } });
    await waitFor(() => {
      expect(callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "PATCH")
        .map(callBody)).toContainEqual({ status: "in_progress" });
      expect(screen.getAllByText("Em andamento").length).toBeGreaterThan(0);
    });
  });

  it("persists position and creates one study session when playback pauses", async () => {
    const fetchMock = installWorkspaceFetch();
    const now = vi.spyOn(Date, "now").mockReturnValue(10_000);
    const view = render(<WorkspaceShell />);
    await selectLesson();

    playerSync.state.currentTimeSeconds = 12;
    playerSync.state.isPlaying = true;
    view.rerender(<WorkspaceShell />);
    now.mockReturnValue(15_500);
    playerSync.state.currentTimeSeconds = 24;
    playerSync.state.isPlaying = false;
    view.rerender(<WorkspaceShell />);
    view.rerender(<WorkspaceShell />);

    await waitFor(() => {
      expect(callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "PATCH")
        .map(callBody)).toContainEqual({ lastPositionSeconds: 24 });
      expect(callsFor(fetchMock, "/api/study-sessions", "POST")).toHaveLength(1);
      expect(screen.getAllByText("Em andamento").length).toBeGreaterThan(0);
    });
    const session = callBody(
      callsFor(fetchMock, "/api/study-sessions", "POST")[0]!,
    );
    expect(session).toMatchObject({
      lessonId: lessons[0].id,
      durationSeconds: 5,
    });
    expect(typeof session.startedAt).toBe("string");
  });

  it("reflects the in-progress transition when a session is recorded at position zero", async () => {
    const fetchMock = installWorkspaceFetch();
    const now = vi.spyOn(Date, "now").mockReturnValue(50_000);
    const view = render(<WorkspaceShell />);
    await selectLesson();

    playerSync.state.isPlaying = true;
    view.rerender(<WorkspaceShell />);
    now.mockReturnValue(52_000);
    playerSync.state.isPlaying = false;
    view.rerender(<WorkspaceShell />);

    await waitFor(() => {
      expect(callsFor(fetchMock, "/api/study-sessions", "POST")).toHaveLength(1);
      expect(
        callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "PATCH"),
      ).toHaveLength(0);
      expect(screen.getAllByText("Em andamento").length).toBeGreaterThan(0);
    });
  });

  it("persists the active lesson when switching lessons", async () => {
    const fetchMock = installWorkspaceFetch();
    const now = vi.spyOn(Date, "now").mockReturnValue(20_000);
    const view = render(<WorkspaceShell />);
    await selectLesson(0);

    playerSync.state.currentTimeSeconds = 33;
    playerSync.state.isPlaying = true;
    view.rerender(<WorkspaceShell />);
    now.mockReturnValue(24_000);
    playerSync.state.isPlaying = false;
    await selectLesson(1);

    await waitFor(() => {
      expect(callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "PATCH")
        .map(callBody)).toContainEqual({ lastPositionSeconds: 33 });
      expect(callsFor(fetchMock, "/api/study-sessions", "POST")).toHaveLength(1);
    });
  });

  it("persists a study session once when the workspace unmounts during playback", async () => {
    const fetchMock = installWorkspaceFetch();
    const now = vi.spyOn(Date, "now").mockReturnValue(30_000);
    const view = render(<WorkspaceShell />);
    await selectLesson();

    playerSync.state.currentTimeSeconds = 51;
    playerSync.state.isPlaying = true;
    view.rerender(<WorkspaceShell />);
    view.rerender(<WorkspaceShell />);
    now.mockReturnValue(36_000);
    view.unmount();

    await waitFor(() => {
      expect(callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "PATCH")
        .map(callBody)).toContainEqual({ lastPositionSeconds: 51 });
      expect(callsFor(fetchMock, "/api/study-sessions", "POST")).toHaveLength(1);
    });
  });

  it.each([400, 404, 500])(
    "shows a friendly retry state when progress GET returns %i",
    async (status) => {
      const fetchMock = installWorkspaceFetch({
        progressGetStatuses: [status, 200],
      });
      render(<WorkspaceShell />);
      await selectLesson();

      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).not.toContain(
        "SUPABASE_SECRET_KEY",
      );
      fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

      await screen.findByRole("combobox", { name: "Status da aula" });
      expect(
        callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "GET"),
      ).toHaveLength(2);
    },
  );

  it.each([400, 404, 500])(
    "shows a friendly status update error for HTTP %i",
    async (status) => {
      const fetchMock = installWorkspaceFetch({
        progressPatchStatus: status,
      });
      render(<WorkspaceShell />);
      await selectLesson();

      fireEvent.change(
        await screen.findByRole("combobox", { name: "Status da aula" }),
        { target: { value: "completed" } },
      );

      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).not.toContain("SQL details");
      expect(
        callsFor(fetchMock, `/api/lessons/${lessons[0].id}/progress`, "PATCH"),
      ).toHaveLength(1);
    },
  );

  it.each([400, 404, 500])(
    "shows a friendly study-session error for HTTP %i",
    async (status) => {
      const fetchMock = installWorkspaceFetch({ sessionStatus: status });
      const view = render(<WorkspaceShell />);
      await selectLesson();
      const now = vi.spyOn(Date, "now").mockReturnValue(40_000);

      playerSync.state.currentTimeSeconds = 15;
      playerSync.state.isPlaying = true;
      view.rerender(<WorkspaceShell />);
      now.mockReturnValue(43_000);
      playerSync.state.isPlaying = false;
      view.rerender(<WorkspaceShell />);

      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).not.toContain("SQL details");
      expect(callsFor(fetchMock, "/api/study-sessions", "POST")).toHaveLength(1);
    },
  );
});
