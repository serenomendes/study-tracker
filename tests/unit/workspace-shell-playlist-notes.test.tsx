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

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
}));

const player = vi.hoisted(() => ({
  activeNoteId: null as string | null,
  pauseAndCaptureTimestamp: vi.fn(() => 125),
  seekTo: vi.fn(),
  videoIds: [] as Array<string | null>,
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
      activeNoteId: player.activeNoteId,
      playerError: null,
      pauseAndCaptureTimestamp: player.pauseAndCaptureTimestamp,
      seekTo: player.seekTo,
      play: vi.fn(),
    };
  },
}));

const playlist = {
  id: "00000000-0000-4000-8000-000000000001",
  youtubePlaylistId: "PL987",
  title: "Curso de biologia",
  channelTitle: null,
  lessonCount: 2,
};

const currentLesson = {
  id: "00000000-0000-4000-8000-000000000002",
  youtubeVideoId: "video001",
  title: "Introdução",
  position: 0,
  durationSeconds: 642,
  status: "available",
};

const otherLesson = {
  id: "00000000-0000-4000-8000-000000000003",
  youtubeVideoId: "video002",
  title: "Fotossíntese",
  position: 1,
  durationSeconds: 840,
  status: "available",
};

const currentNote = {
  id: "00000000-0000-4000-8000-000000000004",
  lessonId: currentLesson.id,
  lessonTitle: currentLesson.title,
  lessonPosition: currentLesson.position,
  contentMd: "Anotação sobre a clorofila e sua função.",
  timestampSeconds: 125,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
  deepLinkUrl: `/lessons/${currentLesson.id}?t=125`,
};

const otherLessonNote = {
  ...currentNote,
  id: "00000000-0000-4000-8000-000000000005",
  lessonId: otherLesson.id,
  lessonTitle: otherLesson.title,
  lessonPosition: otherLesson.position,
  contentMd: "Revisar as etapas da fotossíntese.",
  timestampSeconds: 185,
  deepLinkUrl: `/lessons/${otherLesson.id}?t=185`,
};

function installFetch(options: {
  listNotes?: (
    url: URL,
    requestNumber: number,
  ) => Promise<Response> | Response;
  lessonNotes?: () => Promise<Response> | Response;
  createNote?: (body: unknown) => Promise<Response> | Response;
} = {}) {
  const listRequests: URL[] = [];
  let listRequestCount = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";

    if (url.pathname === "/api/playlists") {
      return Response.json({ playlists: [playlist] });
    }
    if (url.pathname === `/api/playlists/${playlist.id}/lessons`) {
      return Response.json({
        playlist: {
          id: playlist.id,
          youtubePlaylistId: playlist.youtubePlaylistId,
          title: playlist.title,
          channelTitle: null,
        },
        lessons: [currentLesson, otherLesson],
      });
    }
    if (url.pathname === `/api/lessons/${currentLesson.id}/progress`) {
      return Response.json({
        lessonId: currentLesson.id,
        status: "pending",
        lastPositionSeconds: 0,
        completedAt: null,
      });
    }
    if (url.pathname === `/api/lessons/${currentLesson.id}/notes`) {
      if (method === "POST") {
        const body = JSON.parse(String(init?.body)) as unknown;
        return options.createNote?.(body) ??
          Response.json(
            { item: { ...currentNote, contentMd: "Nota criada." } },
            { status: 201 },
          );
      }
      return options.lessonNotes?.() ?? Response.json({ items: [currentNote] });
    }
    if (url.pathname === "/api/notes") {
      listRequestCount += 1;
      listRequests.push(url);
      return options.listNotes?.(url, listRequestCount) ??
        Response.json({
          playlistId: playlist.id,
          scope: url.searchParams.has("lessonId") ? "lesson" : "playlist",
          totalCount: url.searchParams.has("lessonId") ? 1 : 2,
          nextCursor: null,
          items: [currentNote, otherLessonNote],
        });
    }

    throw new Error(`Unexpected request: ${url.pathname} ${method}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, listRequests };
}

async function selectCurrentLesson() {
  fireEvent.click(
    await screen.findByRole("button", { name: /Curso de biologia/ }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /01 Introdução 10:42/ }),
  );
  await screen.findByRole("heading", { name: "Notas desta aula" });
}

async function openNotesPanel() {
  await selectCurrentLesson();
  fireEvent.click(screen.getByRole("button", { name: "Notas" }));
  return screen.findByRole("region", { name: "Painel de notas" });
}

beforeEach(() => {
  player.activeNoteId = null;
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

describe("workspace playlist notes panel", () => {
  it("opens and focuses from the rail without unloading the current player", async () => {
    installFetch();
    render(<WorkspaceShell />);
    await selectCurrentLesson();
    const playerIdCount = player.videoIds.length;

    fireEvent.click(screen.getByRole("button", { name: "Notas" }));

    const panel = await screen.findByRole("region", { name: "Painel de notas" });
    const searchInput = within(panel).getByRole("searchbox", {
      name: "Pesquisar notas",
    });
    await waitFor(() => expect(document.activeElement).toBe(searchInput));
    expect(player.videoIds.slice(playerIdCount).every(
      (videoId) => videoId === currentLesson.youtubeVideoId,
    )).toBe(true);
  });

  it("switches between the current lesson and playlist scopes and shows the lesson count", async () => {
    const { listRequests } = installFetch();
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();

    await waitFor(() => {
      expect(listRequests.some((url) =>
        url.searchParams.get("playlistId") === playlist.id &&
        url.searchParams.get("lessonId") === currentLesson.id,
      )).toBe(true);
    });
    expect(within(panel).getByText("1")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Trilha" }));

    await waitFor(() => {
      expect(listRequests.some((url) =>
        url.searchParams.get("playlistId") === playlist.id &&
        !url.searchParams.has("lessonId"),
      )).toBe(true);
    });
    expect(within(panel).getByRole("button", { name: "Aula atual" }))
      .toBeTruthy();
  });

  it("debounces search and sends trimmed q with the active scope", async () => {
    const { listRequests } = installFetch();
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();
    const initialRequestCount = listRequests.length;

    fireEvent.change(
      within(panel).getByRole("searchbox", { name: "Pesquisar notas" }),
      { target: { value: "  clorofila  " } },
    );

    await waitFor(() => {
      expect(listRequests.slice(initialRequestCount).some((url) =>
        url.searchParams.get("q") === "clorofila" &&
        url.searchParams.get("lessonId") === currentLesson.id,
      )).toBe(true);
    });
  });

  it("seeks a current-lesson note in place without reloading the video", async () => {
    installFetch();
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();
    const videoIdCount = player.videoIds.length;

    fireEvent.click(
      await within(panel).findByRole("button", { name: "Ir para 02:05" }),
    );

    expect(player.seekTo).toHaveBeenCalledWith(125);
    expect(player.videoIds.slice(videoIdCount).every(
      (videoId) => videoId === currentLesson.youtubeVideoId,
    )).toBe(true);
  });

  it("keeps topic marker links separate from timestamp seek controls", async () => {
    const taggedNote = {
      ...currentNote,
      contentMd: "Revisar #TypeScript e @React.",
    };
    installFetch({
      listNotes: () =>
        Response.json({
          playlistId: playlist.id,
          scope: "lesson",
          totalCount: 1,
          nextCursor: null,
          items: [taggedNote],
        }),
    });
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();

    const topicLink = within(panel).getByRole("link", {
      name: "#TypeScript",
    });
    const referenceLink = within(panel).getByRole(
      "link",
      { name: "@React" },
    );
    const timestampButton = within(panel).getByRole(
      "button",
      { name: "Ir para 02:05" },
    );

    expect(topicLink.getAttribute("href")).toBe("/topics/typescript");
    expect(referenceLink.getAttribute("href")).toBe("/topics/react");
    expect(topicLink.closest("button")).toBeNull();
    expect(timestampButton.closest("a")).toBeNull();

    const videoIdCount = player.videoIds.length;
    fireEvent.click(timestampButton);
    expect(player.seekTo).toHaveBeenCalledWith(125);
    expect(player.videoIds.slice(videoIdCount).every(
      (videoId) => videoId === currentLesson.youtubeVideoId,
    )).toBe(true);
  });

  it("navigates to another lesson using that note's deepLinkUrl", async () => {
    installFetch();
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();
    fireEvent.click(within(panel).getByRole("button", { name: "Trilha" }));

    const otherNote = await within(panel).findByRole("button", {
      name: "Abrir nota: Fotossíntese",
    });
    fireEvent.click(otherNote);

    expect(navigation.push).toHaveBeenCalledWith(otherLessonNote.deepLinkUrl);
  });

  it("captures a timestamp and creates a note without leaving the panel", async () => {
    const { fetchMock } = installFetch({
      createNote: () =>
        Response.json(
          { item: { ...currentNote, contentMd: "Nota criada." } },
          { status: 201 },
        ),
    });
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();

    fireEvent.click(
      within(panel).getByRole("button", { name: "Capturar no tempo atual" }),
    );
    expect(player.pauseAndCaptureTimestamp).toHaveBeenCalledOnce();
    expect(
      (within(panel).getByLabelText("Conteúdo da nota rápida") as HTMLTextAreaElement)
        .value,
    ).toBe("");
    fireEvent.change(
      within(panel).getByLabelText("Conteúdo da nota rápida"),
      { target: { value: "Nota criada." } },
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Salvar nota" }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === `/api/lessons/${currentLesson.id}/notes` &&
          init?.method === "POST",
      )).toBe(true);
    });
    expect(await within(panel).findByText("Nota criada.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Painel de notas" })).toBeTruthy();
    expect(document.activeElement).toBe(
      within(panel).getByLabelText("Conteúdo da nota rápida"),
    );
  });

  it("shows a useful empty state and opens quick capture", async () => {
    installFetch({
      listNotes: () =>
        Response.json({
          playlistId: playlist.id,
          scope: "lesson",
          totalCount: 0,
          nextCursor: null,
          items: [],
        }),
    });
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();

    expect(await within(panel).findByText("Nenhuma nota nesta aula ainda."))
      .toBeTruthy();
    fireEvent.click(
      within(panel).getByRole("button", { name: "Capturar no tempo atual" }),
    );
    expect(within(panel).getByLabelText("Conteúdo da nota rápida")).toBeTruthy();
  });

  it("shows a retry action for load failures and recovers on retry", async () => {
    installFetch({
      listNotes: (_url, requestNumber) =>
        requestNumber === 1
          ? Response.json(
              { message: "SUPABASE_SECRET_KEY=hidden" },
              { status: 500 },
            )
          : Response.json({
              playlistId: playlist.id,
              scope: "lesson",
              totalCount: 1,
              nextCursor: null,
              items: [currentNote],
            }),
    });
    render(<WorkspaceShell />);
    const panel = await openNotesPanel();

    const alert = await within(panel).findByRole("alert");
    expect(alert.textContent).toContain(
      "Não foi possível carregar as notas desta aula.",
    );
    expect(alert.textContent).not.toContain("SUPABASE_SECRET_KEY");
    fireEvent.click(
      within(panel).getByRole("button", { name: "Tentar novamente" }),
    );

    expect(await within(panel).findByText(currentNote.contentMd)).toBeTruthy();
  });
});
