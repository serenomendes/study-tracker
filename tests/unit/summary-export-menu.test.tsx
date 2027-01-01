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
import TopicPage from "../../src/app/topics/[slug]/page";

vi.mock("server-only", () => ({}));

const player = vi.hoisted(() => ({
  videoIds: [] as Array<string | null>,
  seekTo: vi.fn(),
  pauseAndCaptureTimestamp: vi.fn(() => 125),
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

const lessonNote = {
  id: "internal-note-id",
  lessonId: lesson.id,
  contentMd: "Anotação sobre #Biologia e @Darwin.",
  timestampSeconds: 125,
  createdAt: "2026-03-01T10:00:00.000Z",
  updatedAt: "2026-03-01T10:00:00.000Z",
};

const topicHub = {
  topic: {
    slug: "biologia",
    label: "Biologia",
    markerType: "topic" as const,
  },
  notes: [
    {
      id: "internal-topic-note-id",
      contentMarkdown: "Anotação sobre evolução.",
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      playlistId: playlist.id,
      timestampSeconds: 125,
      deepLinkUrl: `/lessons/${lesson.id}?t=125`,
    },
  ],
  resources: [
    {
      id: "internal-resource-id",
      kind: "article_link" as const,
      title: "Artigo",
      url: "https://example.test/biology",
      summary: "Referência de biologia.",
      createdAt: "2026-03-01T10:00:00.000Z",
    },
  ],
  relatedTopics: [],
};

function installWorkspaceFetch(
  playlists = [playlist],
  notes = [lessonNote],
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname === "/api/playlists") {
      return Response.json({ playlists });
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
        status: "pending",
        lastPositionSeconds: 0,
        completedAt: null,
      });
    }
    if (url.pathname === `/api/lessons/${lesson.id}/notes`) {
      return Response.json({ items: notes });
    }
    throw new Error(`Unexpected request: ${url.pathname}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function installTopicFetch(data = topicHub) {
  const fetchMock = vi.fn(async () => Response.json(data));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function installLocalExportApis() {
  let objectUrlNumber = 0;
  const createObjectURL = vi.fn((blob: Blob) => {
    void blob;
    objectUrlNumber += 1;
    return `blob:study-export-${objectUrlNumber}`;
  });
  const revokeObjectURL = vi.fn();
  class ExportURL extends URL {}
  ExportURL.createObjectURL = createObjectURL;
  ExportURL.revokeObjectURL = revokeObjectURL;
  vi.stubGlobal("URL", ExportURL);

  const downloads: Array<{ href: string; filename: string }> = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
    function (this: HTMLAnchorElement) {
      downloads.push({ href: this.href, filename: this.download });
    },
  );
  const clipboardWriteText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: clipboardWriteText },
  });

  return { createObjectURL, revokeObjectURL, downloads, clipboardWriteText };
}

async function selectLesson() {
  fireEvent.click(
    await screen.findByRole("button", { name: /Curso de biologia/ }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /01 Introdução 10:42/ }),
  );
  await screen.findByText(lessonNote.contentMd);
}

async function openExportMenu() {
  const summaryOption = screen.queryByRole("button", {
    name: "Baixar Resumo (.md)",
  });
  if (!summaryOption) {
    fireEvent.click(
      screen.getByRole("button", {
        name: "Exportar Resumo & Mapa Mental",
      }),
    );
  }
  await screen.findByRole("button", { name: "Baixar Resumo (.md)" });
  await screen.findByRole("button", { name: "Baixar Mapa Mental (.mmd)" });
  await screen.findByRole("button", { name: "Copiar Resumo + Mapa" });
  expect(
    screen
      .getByRole("button", { name: "Exportar Resumo & Mapa Mental" })
      .getAttribute("aria-expanded"),
  ).toBe("true");
}

async function expectPoliteFeedback(text: string) {
  const feedback = await screen.findByText(text);
  expect(
    feedback.closest('[aria-live="polite"]')?.getAttribute("aria-live"),
  ).toBe("polite");
}

async function renderTopicPage() {
  const element = await TopicPage({
    params: Promise.resolve({ slug: "biologia" }),
    searchParams: Promise.resolve({}),
  });
  return render(element);
}

beforeEach(() => {
  player.videoIds.length = 0;
  player.seekTo.mockReset();
  player.pauseAndCaptureTimestamp.mockReset();
  player.pauseAndCaptureTimestamp.mockReturnValue(125);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "clipboard");
  vi.unstubAllEnvs();
  window.history.replaceState({}, "", "/");
});

describe("summary and mind map export actions", () => {
  it("downloads deterministic local files, copies their exact combined content, and leaves the player and URL untouched", async () => {
    const fetchMock = installWorkspaceFetch();
    const browser = installLocalExportApis();
    render(<WorkspaceShell />);
    await selectLesson();

    const fetchCount = fetchMock.mock.calls.length;
    const playerIdCount = player.videoIds.length;
    const originalUrl = window.location.href;
    const exportButton = screen.getByRole("button", {
      name: "Exportar Resumo & Mapa Mental",
    });

    expect(exportButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(exportButton);
    await openExportMenu();

    fireEvent.click(screen.getByRole("button", { name: "Baixar Resumo (.md)" }));
    await expectPoliteFeedback("Resumo .md baixado");
    await openExportMenu();
    fireEvent.click(
      screen.getByRole("button", { name: "Baixar Mapa Mental (.mmd)" }),
    );
    await expectPoliteFeedback("Mapa .mmd baixado");
    await openExportMenu();
    fireEvent.click(
      screen.getByRole("button", { name: "Copiar Resumo + Mapa" }),
    );
    await expectPoliteFeedback("Copiado");

    await waitFor(() => {
      expect(browser.revokeObjectURL).toHaveBeenCalledTimes(2);
    });
    expect(browser.downloads).toHaveLength(2);
    expect(browser.downloads[0]?.filename).toMatch(/-resumo\.md$/);
    expect(browser.downloads[1]?.filename).toMatch(/-mapa-mental\.mmd$/);
    expect(browser.downloads[0]?.href).toBe("blob:study-export-1");
    expect(browser.downloads[1]?.href).toBe("blob:study-export-2");

    const summaryBlob = browser.createObjectURL.mock.calls[0]?.[0];
    const mindMapBlob = browser.createObjectURL.mock.calls[1]?.[0];
    expect(summaryBlob).toBeInstanceOf(Blob);
    expect(mindMapBlob).toBeInstanceOf(Blob);
    if (!summaryBlob || !mindMapBlob) {
      throw new Error("Expected both local export blobs");
    }
    const summaryText = await summaryBlob.text();
    const mindMapText = await mindMapBlob.text();
    expect(browser.clipboardWriteText).toHaveBeenCalledWith(
      `${summaryText.trimEnd()}\n\n\`\`\`mermaid\n${mindMapText.trimEnd()}\n\`\`\`\n`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(fetchCount);
    expect(window.location.href).toBe(originalUrl);
    expect(
      player.videoIds.slice(playerIdCount).every(
        (videoId) => videoId === lesson.youtubeVideoId,
      ),
    ).toBe(true);
  });

  it("exports the current topic locally from the Hub without making another request", async () => {
    const fetchMock = installTopicFetch();
    const browser = installLocalExportApis();
    vi.stubEnv("VERCEL_URL", "study-tracker.test");
    await renderTopicPage();

    const fetchCount = fetchMock.mock.calls.length;
    fireEvent.click(
      screen.getByRole("button", {
        name: "Exportar Resumo & Mapa Mental",
      }),
    );
    await openExportMenu();
    fireEvent.click(
      screen.getByRole("button", { name: "Baixar Resumo (.md)" }),
    );

    await expectPoliteFeedback("Resumo .md baixado");
    expect(browser.downloads[0]?.filename).toBe("biologia-resumo.md");
    expect(fetchMock).toHaveBeenCalledTimes(fetchCount);
  });

  it("keeps export unavailable when the workspace has no playlist data", async () => {
    installWorkspaceFetch([]);
    render(<WorkspaceShell />);

    await screen.findByText("Nenhuma playlist no workspace");
    const exportButton = screen.getByRole("button", {
      name: "Exportar Resumo & Mapa Mental",
    });
    expect(
      exportButton.hasAttribute("disabled") ||
        exportButton.getAttribute("aria-disabled") === "true",
    ).toBe(true);
  });

  it("blocks export for a topic with no notes or resources with an explicit empty-state explanation", async () => {
    installTopicFetch({
      ...topicHub,
      notes: [],
      resources: [],
    });
    vi.stubEnv("VERCEL_URL", "study-tracker.test");
    await renderTopicPage();

    const exportButton = screen.queryByRole("button", {
      name: "Exportar Resumo & Mapa Mental",
    });
    const emptyExportMessage = screen.queryByText(
      /exportação indisponível|não há dados para exportar/i,
    );
    expect(
      exportButton?.hasAttribute("disabled") ||
        exportButton?.getAttribute("aria-disabled") === "true" ||
        emptyExportMessage,
    ).toBeTruthy();
  });

  it("shows a clear live fallback when clipboard access is unavailable", async () => {
    const fetchMock = installTopicFetch();
    vi.stubEnv("VERCEL_URL", "study-tracker.test");
    await renderTopicPage();
    await openExportMenu();
    Reflect.deleteProperty(navigator, "clipboard");

    fireEvent.click(
      screen.getByRole("button", { name: "Copiar Resumo + Mapa" }),
    );

    const fallbackMessage = await screen.findByText(
      /não foi possível copiar|área de transferência indisponível/i,
    );
    expect(
      fallbackMessage.closest('[aria-live="polite"]')?.getAttribute("aria-live"),
    ).toBe("polite");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
