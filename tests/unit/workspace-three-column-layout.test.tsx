// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import WorkspaceShell from "../../src/components/workspace/workspace-shell";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
const player = vi.hoisted(() => ({
  videoIds: [] as Array<string | null>,
  pauseAndCaptureTimestamp: vi.fn(() => 125),
  seekTo: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

vi.mock("../../src/components/use-youtube-player-sync", () => ({
  useYouTubePlayerSync: (options: { videoId: string | null }) => {
    player.videoIds.push(options.videoId);
    return {
      containerRef: { current: null },
      isReady: true,
      isPlaying: false,
      currentTimeSeconds: 125,
      activeNoteId: null,
      playerError: null,
      pauseAndCaptureTimestamp: player.pauseAndCaptureTimestamp,
      seekTo: player.seekTo,
      play: vi.fn(),
    };
  },
}));

const playlist = {
  id: "00000000-0000-4000-8000-000000000101",
  youtubePlaylistId: "PL-3COL",
  title: "Fundamentos de TypeScript",
  channelTitle: "Canal de estudo",
  lessonCount: 1,
};

const lesson = {
  id: "00000000-0000-4000-8000-000000000102",
  youtubeVideoId: "video-three-columns",
  title: "Tipos básicos",
  position: 0,
  durationSeconds: 642,
  status: "available",
};

const note = {
  id: "00000000-0000-4000-8000-000000000103",
  lessonId: lesson.id,
  lessonTitle: lesson.title,
  lessonPosition: lesson.position,
  contentMd: "Revisar #TypeScript e @React.",
  timestampSeconds: 125,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
  deepLinkUrl: `/lessons/${lesson.id}?t=125`,
};

const unmarkedNote = {
  ...note,
  id: "00000000-0000-4000-8000-000000000104",
  contentMd: "Anotar uma definição sem marcadores.",
  timestampSeconds: 185,
  deepLinkUrl: `/lessons/${lesson.id}?t=185`,
};

function installFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    if (url.pathname === "/api/playlists") {
      return Response.json({ playlists: [playlist] });
    }
    if (url.pathname === "/api/today-queue") {
      return Response.json({ items: [], goalProgress: null });
    }
    if (url.pathname === "/api/weekly-goal") {
      return Response.json({ goal: null, progress: null });
    }
    if (url.pathname === `/api/playlists/${playlist.id}/lessons`) {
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
    if (url.pathname === `/api/lessons/${lesson.id}/progress`) {
      return Response.json({
        lessonId: lesson.id,
        status: "in_progress",
        lastPositionSeconds: 321,
        completedAt: null,
      });
    }
    if (url.pathname === `/api/lessons/${lesson.id}/notes`) {
      return Response.json({ items: [note, unmarkedNote] });
    }
    if (url.pathname === "/api/notes") {
      return Response.json({
        playlistId: playlist.id,
        scope: url.searchParams.has("lessonId") ? "lesson" : "playlist",
        totalCount: 2,
        nextCursor: null,
        items: [note, unmarkedNote],
      });
    }
    if (url.pathname === `/api/notes/${note.id}` && method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected request: ${url.pathname} ${method}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function selectLesson() {
  fireEvent.click(
    await screen.findByRole("button", { name: /Fundamentos de TypeScript/ }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /01 Tipos básicos 10:42/ }),
  );
  await screen.findByRole("heading", { name: "Notas desta aula" });
}

beforeEach(() => {
  player.videoIds.length = 0;
  player.pauseAndCaptureTimestamp.mockReset();
  player.pauseAndCaptureTimestamp.mockReturnValue(125);
  player.seekTo.mockReset();
  navigation.push.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("three-column workspace layout", () => {
  it("shows a collapsible playlist outline with the active lesson and its progress", async () => {
    installFetch();
    render(<WorkspaceShell />);
    await selectLesson();

    const outline = screen.getByRole("complementary", {
      name: "Playlist outline",
    });
    const activeLesson = within(outline).getByRole("button", {
      name: /01 Tipos básicos 10:42/,
    });
    expect(activeLesson.getAttribute("aria-pressed")).toBe("true");
    expect(await within(activeLesson).findByText("50%")).toBeTruthy();

    const collapseButton = within(outline).getByRole("button", {
      name: "Recolher playlist outline",
    });
    expect(collapseButton.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(collapseButton);
    expect(
      within(outline)
        .getByRole("button", { name: "Expandir playlist outline" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("places quick capture in the study column and exposes note search and marker filtering", async () => {
    installFetch();
    render(<WorkspaceShell />);
    await selectLesson();

    const studyColumn = screen.getByRole("region", { name: "Área de estudo" });
    const notesColumn = screen.getByRole("region", {
      name: "Minhas Notas da Aula",
    });
    fireEvent.click(
      within(studyColumn).getByRole("button", { name: "Anotar momento" }),
    );
    expect(player.pauseAndCaptureTimestamp).toHaveBeenCalledOnce();
    expect(
      (within(studyColumn).getByLabelText("Timestamp da nota") as HTMLInputElement)
        .value,
    ).toBe("02:05");

    expect(
      within(notesColumn).getByRole("searchbox", { name: "Pesquisar notas" }),
    ).toBeTruthy();
    expect(within(notesColumn).getByRole("button", { name: "Todas" }))
      .toBeTruthy();
    expect(
      within(notesColumn).getByRole("button", {
        name: "Marcadores (#/@)",
      }),
    ).toBeTruthy();
    expect(
      within(notesColumn).getAllByRole("button", { name: "Editar nota" }),
    ).toHaveLength(2);
    expect(
      within(notesColumn).getAllByRole("button", { name: "Excluir nota" }),
    ).toHaveLength(2);
    expect(within(notesColumn).getByText(unmarkedNote.contentMd)).toBeTruthy();
    fireEvent.click(
      within(notesColumn).getByRole("button", {
        name: "Marcadores (#/@)",
      }),
    );
    expect(
      within(notesColumn).getByText(note.contentMd),
    ).toBeTruthy();
    expect(
      within(notesColumn).queryByText(unmarkedNote.contentMd),
    ).toBeNull();
  });

  it("keeps timestamp seeking separate from topic links and preserves F5 export actions", async () => {
    const fetchMock = installFetch();
    render(<WorkspaceShell />);
    await selectLesson();

    const notesColumn = await screen.findByRole("region", {
      name: "Minhas Notas da Aula",
    });
    const timestamp = within(notesColumn).getByRole("button", {
      name: "Ir para 02:05",
    });
    const topicLink = within(notesColumn).getByRole("link", {
      name: "#TypeScript",
    });
    const referenceLink = within(notesColumn).getByRole("link", {
      name: "@React",
    });
    expect(topicLink.getAttribute("href")).toBe("/topics/typescript");
    expect(referenceLink.getAttribute("href")).toBe("/topics/react");
    expect(timestamp.closest("a")).toBeNull();
    expect(topicLink.closest("button")).toBeNull();

    const videoCount = player.videoIds.length;
    fireEvent.click(timestamp);
    expect(player.seekTo).toHaveBeenCalledWith(125);
    expect(player.videoIds.slice(videoCount).every(
      (videoId) => videoId === lesson.youtubeVideoId,
    )).toBe(true);

    const exportButton = screen.getByRole("button", {
      name: "Exportar Resumo & Mapa Mental",
    });
    expect(exportButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(exportButton);
    expect(
      screen.getByRole("button", { name: "Baixar Resumo (.md)" }),
    ).toBeTruthy();
    expect(fetchMock.mock.calls.every(([input]) => {
      const url = new URL(String(input), "http://localhost");
      return url.pathname.startsWith("/api/");
    })).toBe(true);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copiar Resumo + Mapa" }))
        .toBeTruthy();
    });
  });
});
