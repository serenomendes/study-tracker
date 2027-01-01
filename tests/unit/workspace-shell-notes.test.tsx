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

const playerSync = vi.hoisted(() => ({
  activeNoteId: null as string | null,
  playerError: null as "embed_blocked" | "api_unavailable" | null,
  initialSeekOptions: [] as Array<number | null | undefined>,
  pauseAndCaptureTimestamp: vi.fn(() => 125),
  seekTo: vi.fn(),
  play: vi.fn(),
}));

vi.mock("../../src/components/use-youtube-player-sync", () => ({
  useYouTubePlayerSync: (options: { initialSeekSeconds?: number | null }) => {
    playerSync.initialSeekOptions.push(options.initialSeekSeconds);
    return {
      containerRef: { current: null },
      isReady: playerSync.playerError === null,
      isPlaying: false,
      currentTimeSeconds: 125,
      activeNoteId: playerSync.activeNoteId,
      playerError: playerSync.playerError,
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
  lessonCount: 1,
  createdAt: "2026-03-01T10:00:00.000Z",
};

const lesson = {
  id: "00000000-0000-4000-8000-000000000002",
  youtubeVideoId: "video001",
  title: "Introdução",
  position: 0,
  durationSeconds: 642,
  status: "available",
};

type Note = {
  id: string;
  lessonId: string;
  contentMd: string;
  timestampSeconds: number | null;
  createdAt: string;
  updatedAt: string;
};

const noteAt125: Note = {
  id: "00000000-0000-4000-8000-000000000003",
  lessonId: lesson.id,
  contentMd: "Uma observação ancorada.",
  timestampSeconds: 125,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
};

const generalNote: Note = {
  ...noteAt125,
  id: "00000000-0000-4000-8000-000000000004",
  contentMd: "Uma nota geral.",
  timestampSeconds: null,
};

const notesUrl = `/api/lessons/${lesson.id}/notes`;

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

function installWorkspaceFetch(
  notesResponse: () => Promise<Response> = async () =>
    Response.json({ items: [] }),
) {
  return installFetch(async (input) => {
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
          channelTitle: null,
        },
        lessons: [lesson],
      });
    }
    if (url === notesUrl) {
      return notesResponse();
    }
    throw new Error(`Unexpected request: ${url}`);
  });
}

async function selectLesson() {
  fireEvent.click(
    await screen.findByRole("button", { name: /Curso de biologia/ }),
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: /01 Introdução 10:42/,
    }),
  );
  await screen.findByRole("heading", { name: "Notas desta aula" });
}

function requestBody(fetchMock: ReturnType<typeof installFetch>, url: string) {
  const call = fetchMock.mock.calls.find(
    ([input, init]) => String(input) === url && init?.body !== undefined,
  );
  return call?.[1]?.body ? JSON.parse(String(call[1].body)) : null;
}

beforeEach(() => {
  playerSync.activeNoteId = null;
  playerSync.playerError = null;
  playerSync.initialSeekOptions.length = 0;
  playerSync.pauseAndCaptureTimestamp.mockReset();
  playerSync.pauseAndCaptureTimestamp.mockReturnValue(125);
  playerSync.seekTo.mockReset();
  playerSync.play.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("workspace lesson notes", () => {
  it("loads notes and displays them in timestamp order", async () => {
    let resolveNotes: ((response: Response) => void) | undefined;
    installWorkspaceFetch(
      () =>
        new Promise<Response>((resolve) => {
          resolveNotes = resolve;
        }),
    );
    render(<WorkspaceShell />);
    await selectLesson();

    expect(screen.getByText(/Carregando notas/)).toBeTruthy();
    resolveNotes?.(
      Response.json({
        items: [
          generalNote,
          { ...noteAt125, id: "later", timestampSeconds: 185 },
          { ...noteAt125, id: "earlier", timestampSeconds: 60 },
        ],
      }),
    );

    const noteList = await screen.findByRole("list", {
      name: "Notas da aula",
    });
    const noteItems = within(noteList).getAllByRole("listitem");
    expect(noteItems.map((item) => item.textContent)).toEqual([
      expect.stringContaining("[01:00]"),
      expect.stringContaining("[03:05]"),
      expect.stringContaining("Nota geral"),
    ]);
  });

  it("renders note markers as independent links to their topic pages", async () => {
    installWorkspaceFetch(async () =>
      Response.json({
        items: [
          {
            ...noteAt125,
            contentMd: "Revisar #TypeScript e @React.",
          },
        ],
      }),
    );
    render(<WorkspaceShell />);
    await selectLesson();

    const noteList = await screen.findByRole("list", {
      name: "Notas da aula",
    });
    const topicLink = within(noteList).getByRole("link", {
      name: "#TypeScript",
    });
    const referenceLink = within(noteList).getByRole("link", {
      name: "@React",
    });

    expect(topicLink.getAttribute("href")).toBe("/topics/typescript");
    expect(referenceLink.getAttribute("href")).toBe("/topics/react");
  });

  it("shows a clear empty state when an aula has no notes", async () => {
    installWorkspaceFetch();
    render(<WorkspaceShell />);
    await selectLesson();

    expect(await screen.findByText("Nenhuma nota nesta aula ainda."))
      .toBeTruthy();
  });

  it("captures the timestamp while pausing and creates a timestamped note", async () => {
    const fetchMock = installWorkspaceFetch();
    fetchMock.mockImplementation(async (input, init) => {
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
            channelTitle: null,
          },
          lessons: [lesson],
        });
      }
      if (url === notesUrl && init?.method === "POST") {
        return Response.json(
          {
            item: {
              ...noteAt125,
              contentMd: "Registrar essa explicação.",
            },
          },
          { status: 201 },
        );
      }
      if (url === notesUrl) {
        return Response.json({ items: [] });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    render(<WorkspaceShell />);
    await selectLesson();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar nota" }));

    expect(playerSync.pauseAndCaptureTimestamp).toHaveBeenCalledOnce();
    expect(
      (screen.getByLabelText("Timestamp da nota") as HTMLInputElement).value,
    ).toBe("02:05");
    fireEvent.change(screen.getByLabelText("Conteúdo da nota"), {
      target: { value: "Registrar essa explicação." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));

    await waitFor(() => {
      expect(requestBody(fetchMock, notesUrl)).toEqual({
        contentMd: "Registrar essa explicação.",
        timestampSeconds: 125,
      });
    });
    expect(playerSync.play).not.toHaveBeenCalled();
  });

  it("creates a general note with a null timestamp", async () => {
    const fetchMock = installWorkspaceFetch();
    fetchMock.mockImplementation(async (input, init) => {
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
            channelTitle: null,
          },
          lessons: [lesson],
        });
      }
      if (url === notesUrl && init?.method === "POST") {
        return Response.json({ item: generalNote }, { status: 201 });
      }
      if (url === notesUrl) {
        return Response.json({ items: [] });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    render(<WorkspaceShell />);
    await selectLesson();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar nota" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Nota geral" }));
    fireEvent.change(screen.getByLabelText("Conteúdo da nota"), {
      target: { value: "Uma nota sem timestamp." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));

    await waitFor(() => {
      expect(requestBody(fetchMock, notesUrl)).toEqual({
        contentMd: "Uma nota sem timestamp.",
        timestampSeconds: null,
      });
    });
    expect(playerSync.pauseAndCaptureTimestamp).toHaveBeenCalledOnce();
  });

  it("seeks from the timestamp badge and highlights the note immediately", async () => {
    installWorkspaceFetch(async () => Response.json({ items: [noteAt125] }));
    render(<WorkspaceShell />);
    await selectLesson();

    const noteItem = await screen.findByRole("listitem");
    fireEvent.click(
      within(noteItem).getByRole("button", { name: "Ir para 02:05" }),
    );

    expect(playerSync.seekTo).toHaveBeenCalledWith(125);
    expect(noteItem.getAttribute("aria-current")).toBe("time");
  });

  it("highlights and smoothly scrolls to the note active during playback", async () => {
    installWorkspaceFetch(async () => Response.json({ items: [noteAt125] }));
    const { rerender } = render(<WorkspaceShell />);
    await selectLesson();
    const noteItem = await screen.findByRole("listitem");
    const scrollIntoView = vi.fn();
    Object.defineProperty(noteItem, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });

    playerSync.activeNoteId = noteAt125.id;
    rerender(<WorkspaceShell />);

    await waitFor(() => {
      expect(noteItem.getAttribute("aria-current")).toBe("time");
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "nearest",
      });
    });
  });

  it("updates note content and timestamp with PATCH", async () => {
    const fetchMock = installWorkspaceFetch(
      async () => Response.json({ items: [noteAt125] }),
    );
    fetchMock.mockImplementation(async (input, init) => {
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
            channelTitle: null,
          },
          lessons: [lesson],
        });
      }
      if (url === notesUrl && (!init?.method || init.method === "GET")) {
        return Response.json({ items: [noteAt125] });
      }
      if (url === `/api/notes/${noteAt125.id}` && init?.method === "PATCH") {
        return Response.json({
          item: {
            ...noteAt125,
            contentMd: "Texto revisado.",
            timestampSeconds: 185,
          },
        });
      }
      throw new Error(`Unexpected request: ${url} ${init?.method}`);
    });
    render(<WorkspaceShell />);
    await selectLesson();
    const noteItem = await screen.findByRole("listitem");
    fireEvent.click(
      within(noteItem).getByRole("button", { name: "Editar nota" }),
    );
    fireEvent.change(screen.getByLabelText("Conteúdo da nota"), {
      target: { value: "Texto revisado." },
    });
    fireEvent.change(screen.getByLabelText("Timestamp da nota"), {
      target: { value: "03:05" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => {
      expect(requestBody(fetchMock, `/api/notes/${noteAt125.id}`)).toEqual({
        contentMd: "Texto revisado.",
        timestampSeconds: 185,
      });
    });
  });

  it("deletes a note and removes it from the visible list", async () => {
    const fetchMock = installWorkspaceFetch(
      async () => Response.json({ items: [noteAt125] }),
    );
    fetchMock.mockImplementation(async (input, init) => {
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
            channelTitle: null,
          },
          lessons: [lesson],
        });
      }
      if (url === notesUrl && (!init?.method || init.method === "GET")) {
        return Response.json({ items: [noteAt125] });
      }
      if (url === `/api/notes/${noteAt125.id}` && init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected request: ${url} ${init?.method}`);
    });
    render(<WorkspaceShell />);
    await selectLesson();
    const noteItem = await screen.findByRole("listitem");
    fireEvent.click(
      within(noteItem).getByRole("button", { name: "Excluir nota" }),
    );

    await waitFor(() => {
      expect(screen.queryByText("Uma observação ancorada.")).toBeNull();
    });
    expect(fetchMock.mock.calls.some(
      ([input, init]) =>
        String(input) === `/api/notes/${noteAt125.id}` &&
        init?.method === "DELETE",
    )).toBe(true);
  });

  it("allows manual [mm:ss] timestamps when the player is unavailable", async () => {
    playerSync.playerError = "embed_blocked";
    const fetchMock = installWorkspaceFetch();
    fetchMock.mockImplementation(async (input, init) => {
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
            channelTitle: null,
          },
          lessons: [lesson],
        });
      }
      if (url === notesUrl && init?.method === "POST") {
        return Response.json({ item: noteAt125 }, { status: 201 });
      }
      if (url === notesUrl) {
        return Response.json({ items: [] });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    render(<WorkspaceShell />);
    await selectLesson();
    expect(
      screen.getByRole("link", { name: "Abrir no YouTube" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar nota" }));

    expect(playerSync.pauseAndCaptureTimestamp).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Timestamp da nota"), {
      target: { value: "[02:05]" },
    });
    fireEvent.change(screen.getByLabelText("Conteúdo da nota"), {
      target: { value: "Anotação manual." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));

    await waitFor(() => {
      expect(requestBody(fetchMock, notesUrl)).toEqual({
        contentMd: "Anotação manual.",
        timestampSeconds: 125,
      });
    });
  });

  it.each([
    [400, "Não foi possível carregar as notas desta aula."],
    [404, "Não foi possível carregar as notas desta aula."],
    [500, "Não foi possível carregar as notas desta aula."],
  ])(
    "shows a friendly retry state for notes GET HTTP %i without raw details",
    async (status, message) => {
      installWorkspaceFetch(async () =>
        Response.json(
          { code: "INTERNAL_ERROR", message: "SUPABASE_SECRET_KEY=hidden" },
          { status },
        ),
      );
      render(<WorkspaceShell />);
      await selectLesson();

      const noteError = await screen.findByText(message);
      const alert = noteError.closest('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain(message);
      expect(alert?.textContent).not.toContain("SUPABASE_SECRET_KEY");
      expect(alert?.querySelector("button")?.textContent).toBe(
        "Tentar novamente",
      );
    },
  );

  it("parses ?t= and passes the deep-link timestamp to the player hook", async () => {
    window.history.replaceState({}, "", "/?t=185");
    installWorkspaceFetch();
    render(<WorkspaceShell />);
    await selectLesson();

    await waitFor(() => {
      expect(playerSync.initialSeekOptions).toContain(185);
    });
  });
});
