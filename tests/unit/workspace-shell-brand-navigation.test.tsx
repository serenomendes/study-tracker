// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import WorkspaceShell from "../../src/components/workspace/workspace-shell";

const player = vi.hoisted(() => ({
  seekTo: vi.fn(),
  pauseAndCaptureTimestamp: vi.fn(() => 0),
  play: vi.fn(),
}));

vi.mock("../../src/components/use-youtube-player-sync", () => ({
  useYouTubePlayerSync: () => ({
    containerRef: { current: null },
    isReady: true,
    isPlaying: false,
    currentTimeSeconds: 0,
    activeNoteId: null,
    playerError: null,
    pauseAndCaptureTimestamp: player.pauseAndCaptureTimestamp,
    seekTo: player.seekTo,
    play: player.play,
  }),
}));

function installFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/playlists") {
      return Response.json({ playlists: [] });
    }
    if (url === "/api/today-queue") {
      return Response.json({ items: [] });
    }
    if (url === "/api/weekly-goal") {
      return Response.json({ goal: null, progress: null });
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("workspace brand navigation", () => {
  it("renders the official horizontal brand mark and the approved navigation items", async () => {
    installFetch();
    render(<WorkspaceShell />);

    await screen.findByText("Nenhuma playlist no workspace");
    const logo = screen.getByRole("img", {
      name: /Aprendendo Tecnologia/i,
    });
    expect(
      decodeURIComponent(logo.getAttribute("src") ?? ""),
    ).toContain("/brand/id_horizontal_positiva.png");

    expect(
      screen.getByRole("link", { name: "Workspace" }).getAttribute("href"),
    ).toBe("/");
    expect(screen.getByRole("button", { name: "Fila Hoje" })).toBeTruthy();
    expect(screen.getByText("Hub de Tópicos")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Metas Semanais" })).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Exportar Resumo & Mapa Mental",
      }),
    ).toBeTruthy();
  });

  it("keeps the hub disabled and explains why export is unavailable without data", async () => {
    installFetch();
    render(<WorkspaceShell />);

    await screen.findByText("Nenhuma playlist no workspace");
    const hubEntry = screen
      .getByText("Hub de Tópicos")
      .closest('[aria-disabled="true"]');
    expect(hubEntry).not.toBeNull();
    expect(hubEntry?.getAttribute("href")).toBeNull();
    expect(hubEntry?.getAttribute("title")).toMatch(/marcadores|#|@/i);

    const exportButton = screen.getByRole("button", {
      name: "Exportar Resumo & Mapa Mental",
    });
    expect(
      exportButton.hasAttribute("disabled") ||
        exportButton.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    expect(exportButton.getAttribute("title")).toBe(
      "Exportação indisponível: não há dados para exportar.",
    );
  });

  it("opens the existing Hoje and weekly-goal view from the top navigation", async () => {
    installFetch();
    render(<WorkspaceShell />);

    await screen.findByText("Nenhuma playlist no workspace");
    fireEvent.click(screen.getByRole("button", { name: "Fila Hoje" }));
    expect(await screen.findByRole("heading", { name: "Hoje" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Metas Semanais" }));
    expect(
      await screen.findByRole("region", { name: "Meta de estudo" }),
    ).toBeTruthy();
  });
});
