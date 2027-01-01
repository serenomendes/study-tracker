// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import WorkspaceShell from "../../src/components/workspace/workspace-shell";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

describe("workspace Today queue and weekly goal", () => {
  it("loads and displays the Today queue and weekly progress", async () => {
    let resolveQueue: ((response: Response) => void) | undefined;
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/playlists") {
        return Response.json({ playlists: [] });
      }
      if (url === "/api/today-queue") {
        return new Promise<Response>((resolve) => {
          resolveQueue = resolve;
        });
      }
      if (url === "/api/weekly-goal") {
        return Response.json({
          goal: { dailyTargetMinutes: 30, weeklyTargetMinutes: 150 },
          progress: {
            dailyTargetMinutes: 30,
            weeklyTargetMinutes: 150,
            todayMinutes: 12,
            weekMinutes: 64,
          },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<WorkspaceShell />);
    fireEvent.click(await screen.findByRole("button", { name: "Hoje" }));

    expect(await screen.findByText("Carregando fila de hoje…")).toBeTruthy();
    resolveQueue?.(
      Response.json({
        items: [
          {
            lessonId: "00000000-0000-4000-8000-000000000002",
            playlistId: "00000000-0000-4000-8000-000000000001",
            title: "Introdução",
            progressStatus: "in_progress",
            lastPositionSeconds: 185,
            reason: "resume",
            deepLinkUrl:
              "/lessons/00000000-0000-4000-8000-000000000002?t=185",
          },
        ],
        goalProgress: null,
      }),
    );

    expect(await screen.findByRole("button", { name: /Introdução/ }))
      .toBeTruthy();
    expect(screen.getByText("Retomar aula")).toBeTruthy();
    expect(screen.getByText("12 / 30 min")).toBeTruthy();
    expect(screen.getByText("64 / 150 min")).toBeTruthy();
  });

  it("shows a clear empty state when the Today queue has no lessons", async () => {
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/playlists") {
        return Response.json({ playlists: [] });
      }
      if (url === "/api/today-queue") {
        return Response.json({ items: [], goalProgress: null });
      }
      if (url === "/api/weekly-goal") {
        return Response.json({ goal: null, progress: null });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<WorkspaceShell />);
    fireEvent.click(await screen.findByRole("button", { name: "Hoje" }));

    expect(await screen.findByText("Sua fila de hoje está vazia.")).toBeTruthy();
    expect(
      screen.getByText(
        "Defina uma meta diária e semanal para acompanhar seu ritmo.",
      ),
    ).toBeTruthy();
  });

  it("shows a safe queue error and retries the request", async () => {
    let queueReads = 0;
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/playlists") {
        return Response.json({ playlists: [] });
      }
      if (url === "/api/today-queue") {
        queueReads += 1;
        if (queueReads === 1) {
          return Response.json(
            { code: "INTERNAL_ERROR", message: "SQL secret detail" },
            { status: 500 },
          );
        }
        return Response.json({ items: [], goalProgress: null });
      }
      if (url === "/api/weekly-goal") {
        return Response.json({ goal: null, progress: null });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<WorkspaceShell />);
    fireEvent.click(await screen.findByRole("button", { name: "Hoje" }));

    expect(
      await screen.findByText("Não foi possível carregar a fila de hoje."),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("SQL secret detail");
    fireEvent.click(
      screen.getByRole("button", { name: "Recarregar fila de hoje" }),
    );

    expect(await screen.findByText("Sua fila de hoje está vazia.")).toBeTruthy();
    expect(queueReads).toBe(2);
  });

  it("opens the selected queue lesson in the workspace canvas", async () => {
    const playlist = {
      id: "00000000-0000-4000-8000-000000000001",
      youtubePlaylistId: "PL987",
      title: "Curso de biologia",
      channelTitle: null,
      lessonCount: 1,
    };
    const lesson = {
      id: "00000000-0000-4000-8000-000000000002",
      youtubeVideoId: "video001",
      title: "Introdução",
      position: 0,
      durationSeconds: 642,
      status: "available",
    };
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/playlists") {
        return Response.json({ playlists: [playlist] });
      }
      if (url === `/api/playlists/${playlist.id}/lessons`) {
        return Response.json({
          playlist: {
            id: playlist.id,
            youtubePlaylistId: playlist.youtubePlaylistId,
            title: playlist.title,
            channelTitle: playlist.channelTitle,
          },
          lessons: [lesson],
        });
      }
      if (url === "/api/today-queue") {
        return Response.json({
          items: [
            {
              lessonId: lesson.id,
              playlistId: playlist.id,
              title: lesson.title,
              progressStatus: "in_progress",
              lastPositionSeconds: 185,
              reason: "resume",
              deepLinkUrl: `/lessons/${lesson.id}?t=185`,
            },
          ],
          goalProgress: null,
        });
      }
      if (url === "/api/weekly-goal") {
        return Response.json({ goal: null, progress: null });
      }
      if (url === `/api/lessons/${lesson.id}/progress`) {
        return Response.json({
          lessonId: lesson.id,
          status: "in_progress",
          lastPositionSeconds: 185,
          completedAt: null,
        });
      }
      if (url === `/api/lessons/${lesson.id}/notes`) {
        return Response.json({ items: [] });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<WorkspaceShell />);
    expect(
      await screen.findByRole("button", { name: /01 Introdução 10:42/ }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Introdução · Retomar aula",
      }),
    );

    expect(
      await screen.findByRole("heading", { name: "Introdução" }),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([url]) => String(url) === `/api/lessons/${lesson.id}/progress`,
      ),
    ).toBe(true);
  });

  it("saves editable daily and weekly targets through the server route", async () => {
    let savedGoal: {
      dailyTargetMinutes: number;
      weeklyTargetMinutes: number;
    } | null = null;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/playlists") {
        return Response.json({ playlists: [] });
      }
      if (url === "/api/today-queue") {
        return Response.json({ items: [], goalProgress: null });
      }
      if (url === "/api/weekly-goal" && init?.method === "PUT") {
        savedGoal = JSON.parse(String(init.body)) as {
          dailyTargetMinutes: number;
          weeklyTargetMinutes: number;
        };
        return Response.json({
          goal: savedGoal,
          progress: { ...savedGoal, todayMinutes: 0, weekMinutes: 0 },
        });
      }
      if (url === "/api/weekly-goal") {
        return Response.json({ goal: null, progress: null });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<WorkspaceShell />);
    fireEvent.click(await screen.findByRole("button", { name: "Hoje" }));

    fireEvent.change(await screen.findByLabelText("Meta diária (minutos)"), {
      target: { value: "45" },
    });
    fireEvent.change(screen.getByLabelText("Meta semanal (minutos)"), {
      target: { value: "210" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar meta" }));

    expect(await screen.findByText("Meta salva.")).toBeTruthy();
    expect(savedGoal).toEqual({
      dailyTargetMinutes: 45,
      weeklyTargetMinutes: 210,
    });
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/weekly-goal" && init?.method === "PUT",
      ),
    ).toBe(true);
  });
});
