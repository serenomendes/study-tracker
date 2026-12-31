// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import WorkspaceShell from "../../src/components/workspace/workspace-shell";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function openImportDialog() {
  render(<WorkspaceShell />);
  fireEvent.click(
    screen.getByRole("button", { name: "Importar playlist" }),
  );
  return screen.getByRole("dialog", { name: "Importar playlist" });
}

function enterPlaylistUrl(value = "https://www.youtube.com/playlist?list=PL987") {
  fireEvent.change(screen.getByLabelText("URL ou ID da playlist"), {
    target: { value },
  });
}

function submitImport() {
  fireEvent.click(screen.getByRole("button", { name: "Importar" }));
}

const successfulImport = {
  playlist: {
    id: "database-playlist-1",
    youtubePlaylistId: "PL987",
    title: "Curso importado",
    channelTitle: "Canal de estudos",
    thumbnailUrl: null,
    totalLessons: 3,
  },
};

describe("workspace playlist import", () => {
  it("posts the input and selects the playlist returned by a 201 response", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(successfulImport, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    openImportDialog();
    enterPlaylistUrl();

    submitImport();

    expect(await screen.findByText("Curso importado foi importada com 3 aulas."))
      .toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: /Curso importado/ }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getAllByText("3 aulas importadas").length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/playlists/import",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          urlOrId: "https://www.youtube.com/playlist?list=PL987",
        }),
      }),
    );
  });

  it("shows ConflictBanner for 409 and opens the existing playlist on action", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { code: "ALREADY_EXISTS", playlistId: "existing-playlist-id" },
          { status: 409 },
        ),
      ),
    );
    openImportDialog();
    enterPlaylistUrl();

    submitImport();

    expect(
      await screen.findByText("Esta playlist já está no seu workspace"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir playlist" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: /Playlist existente/ }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it.each([
    [400, "VALIDATION_ERROR", "Confira o link ou ID da playlist e tente novamente."],
    [504, "UPSTREAM_TIMEOUT", "A consulta ao YouTube demorou demais. Tente novamente."],
  ])(
    "shows a safe message for HTTP %i without exposing response details",
    async (status, code, message) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
          Response.json(
            { code, message: "SUPABASE_SECRET_KEY=do-not-display" },
            { status },
          ),
        ),
      );
      openImportDialog();
      enterPlaylistUrl();

      submitImport();

      const error = await screen.findByRole("alert");
      expect(error.textContent).toContain(message);
      expect(error.textContent).not.toContain("do-not-display");
      expect(screen.getByRole("dialog")).toBeTruthy();
    },
  );

  it("validates malformed playlist input before making the request", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    openImportDialog();
    enterPlaylistUrl("https://example.com/playlist?list=PL987");

    submitImport();

    expect(
      screen.getByText("Insira um ID ou link válido de uma playlist do YouTube."),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("exposes the in-flight request as loading and disables resubmission", async () => {
    let resolveRequest: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveRequest = resolve;
          }),
      ),
    );
    openImportDialog();
    enterPlaylistUrl();

    submitImport();

    const submitButton = screen.getByRole("button", { name: /Importando/ });
    expect(submitButton.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("dialog").getAttribute("aria-busy")).toBe("true");

    resolveRequest?.(Response.json(successfulImport, { status: 201 }));
    expect(await screen.findByText("Curso importado foi importada com 3 aulas."))
      .toBeTruthy();
  });
});
