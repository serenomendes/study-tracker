// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import WorkspaceShell from "../../src/components/workspace/workspace-shell";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const playlist = {
  id: "00000000-0000-4000-8000-000000000001",
  youtubePlaylistId: "PL987",
  title: "Curso de biologia",
  channelTitle: null,
  lessonCount: 2,
  createdAt: "2026-03-01T10:00:00.000Z",
};

const playlistLessons = {
  playlist: {
    id: playlist.id,
    youtubePlaylistId: playlist.youtubePlaylistId,
    title: playlist.title,
    channelTitle: null,
  },
  lessons: [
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
  ],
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

describe("workspace playlist and lesson reads", () => {
  it("shows loading while playlists are fetched and then renders the server list", async () => {
    let resolveList: ((response: Response) => void) | undefined;
    installFetch(
      () =>
        new Promise<Response>((resolve) => {
          resolveList = resolve;
        }),
    );

    render(<WorkspaceShell />);

    expect(screen.getByText("Carregando playlists…")).toBeTruthy();
    resolveList?.(Response.json({ playlists: [playlist] }));

    expect(
      await screen.findByRole("button", { name: /Curso de biologia/ }),
    ).toBeTruthy();
    expect(screen.getByText("Canal não informado")).toBeTruthy();
  });

  it("loads lessons and displays the selected lesson in the canvas with original positions", async () => {
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/playlists") {
        return Response.json({ playlists: [playlist] });
      }
      if (String(input) === `/api/playlists/${playlist.id}/lessons`) {
        return Response.json(playlistLessons);
      }
      throw new Error(`Unexpected request: ${String(input)}`);
    });

    render(<WorkspaceShell />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Curso de biologia/ }),
    );
    const lessonButton = await screen.findByRole("button", {
      name: /03 Membrana plasmática 01:01:01/,
    });
    fireEvent.click(lessonButton);

    expect(
      screen.getByRole("heading", { name: "Membrana plasmática" }),
    ).toBeTruthy();
    expect(screen.getByTitle("Player do YouTube: Membrana plasmática"))
      .toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir no YouTube" }).getAttribute("href"))
      .toBe("https://www.youtube.com/watch?v=video003");
    expect(
      fetchMock.mock.calls.some(
        ([url]) => String(url) === `/api/playlists/${playlist.id}/lessons`,
      ),
    ).toBe(true);
  });

  it("refreshes the playlist list and lessons after a successful 201 import", async () => {
    const imported = {
      id: "00000000-0000-4000-8000-000000000004",
      youtubePlaylistId: "PLNEW",
      title: "Playlist recém-importada",
      channelTitle: "Canal de estudos",
      thumbnailUrl: null,
      totalLessons: 1,
    };
    const importedPlaylist = {
      ...playlist,
      id: imported.id,
      youtubePlaylistId: imported.youtubePlaylistId,
      title: imported.title,
      channelTitle: imported.channelTitle,
      lessonCount: imported.totalLessons,
    };
    const importedLessons = {
      playlist: {
        id: imported.id,
        youtubePlaylistId: imported.youtubePlaylistId,
        title: imported.title,
        channelTitle: imported.channelTitle,
      },
      lessons: [
        {
          id: "00000000-0000-4000-8000-000000000005",
          youtubeVideoId: "newvideo01",
          title: "Aula disponível",
          position: 0,
          durationSeconds: 125,
          status: "available",
        },
      ],
    };
    let playlistReads = 0;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/playlists/import") {
        return Response.json({ playlist: imported }, { status: 201 });
      }
      if (url === "/api/playlists") {
        playlistReads += 1;
        return Response.json({
          playlists:
            playlistReads === 1 ? [] : [importedPlaylist],
        });
      }
      if (url === `/api/playlists/${imported.id}/lessons`) {
        return Response.json(importedLessons);
      }
      throw new Error(`Unexpected request: ${url} ${init?.method ?? "GET"}`);
    });

    render(<WorkspaceShell />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Importar playlist" }),
    );
    fireEvent.change(screen.getByLabelText("URL ou ID da playlist"), {
      target: { value: "https://www.youtube.com/playlist?list=PLNEW" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));

    expect(await screen.findByRole("button", { name: /Aula disponível/ }))
      .toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Playlist recém-importada" }),
    ).toBeTruthy();
    expect(screen.queryByText(/detalhes individuais das aulas não fazem parte/i))
      .toBeNull();
    expect(
      fetchMock.mock.calls.some(
        ([url]) =>
          String(url) === `/api/playlists/${imported.id}/lessons`,
      ),
    ).toBe(true);
  });

  it("shows a clear empty state when the server has no playlists", async () => {
    installFetch(async () => Response.json({ playlists: [] }));

    render(<WorkspaceShell />);

    expect(
      await screen.findByText("Nenhuma playlist no workspace"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Importar sua primeira playlist" }),
    ).toBeTruthy();
  });

  it("shows a masked list error and reloads playlists on retry", async () => {
    let listReads = 0;
    installFetch(async (input) => {
      if (String(input) === "/api/playlists") {
        listReads += 1;
        if (listReads === 1) {
          return Response.json(
            { code: "INTERNAL_ERROR", message: "SUPABASE_SECRET_KEY=hidden" },
            { status: 500 },
          );
        }
        return Response.json({ playlists: [playlist] });
      }
      return Response.json(playlistLessons);
    });

    render(<WorkspaceShell />);

    expect(await screen.findByText("Não foi possível carregar as playlists."))
      .toBeTruthy();
    expect(document.body.textContent).not.toContain("SUPABASE_SECRET_KEY");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(
      await screen.findByRole("button", { name: /Curso de biologia/ }),
    ).toBeTruthy();
    expect(listReads).toBe(2);
  });

  it.each([
    [400, "O identificador desta playlist é inválido."],
    [404, "Esta playlist não foi encontrada."],
    [500, "Não foi possível carregar as aulas desta playlist."],
  ])(
    "shows a friendly message for lesson read HTTP %i without exposing raw details",
    async (status, message) => {
      installFetch(async (input) => {
        if (String(input) === "/api/playlists") {
          return Response.json({ playlists: [playlist] });
        }
        return Response.json(
          {
            code: "INTERNAL_ERROR",
            message: "SUPABASE_SECRET_KEY=do-not-display",
          },
          { status },
        );
      });

      render(<WorkspaceShell />);

      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain(message);
      expect(screen.getByRole("alert").textContent).not.toContain("do-not-display");
      expect(
        screen.getByRole("button", { name: "Tentar novamente" }),
      ).toBeTruthy();
    },
  );
});
