// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TopicPage from "../../src/app/topics/[slug]/page";

vi.mock("server-only", () => ({}));

const hub = {
  topic: {
    slug: "typescript",
    label: "TypeScript",
    markerType: "topic" as const,
  },
  notes: [
    {
      id: "note-1",
      contentMarkdown: "Generics e tipos reutilizáveis.",
      lessonId: "lesson-1",
      lessonTitle: "Tipos avançados",
      playlistId: "playlist-1",
      timestampSeconds: 185,
      deepLinkUrl: "/lessons/lesson-1?t=185",
    },
  ],
  resources: [],
  relatedTopics: [{ slug: "react", label: "React" }],
};

function installFetch(
  implementation: (url: URL, requestNumber: number) => Response | Promise<Response>,
) {
  let requestNumber = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    requestNumber += 1;
    return implementation(
      new URL(String(input), "https://study-tracker.test"),
      requestNumber,
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function renderPage(slug: string) {
  const element = await TopicPage({
    params: Promise.resolve({ slug }),
    searchParams: Promise.resolve({}),
  });
  return render(element);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubEnv("VERCEL_URL", "study-tracker.test");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("/topics/[slug]", () => {
  it("normalizes the slug, loads through the public API, and renders notes and related topics", async () => {
    const fetchMock = installFetch(() => Response.json(hub));

    await renderPage("TypeScript");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://study-tracker.test/api/topics/typescript",
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(
      screen.getByRole("heading", { name: "TypeScript" }),
    ).toBeTruthy();
    expect(screen.getByText("#")).toBeTruthy();
    expect(screen.getByText("Tipos avançados")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Tipos avançados/ }).getAttribute("href"),
    ).toBe("/lessons/lesson-1?t=185");
    expect(
      screen.getByRole("link", { name: /React/ }).getAttribute("href"),
    ).toBe("/topics/react");
  });

  it("renders a useful empty state when the topic has no notes, related topics, or resources", async () => {
    installFetch(() =>
      Response.json({
        ...hub,
        notes: [],
        relatedTopics: [],
      }),
    );

    await renderPage("typescript");

    expect(
      screen.getByText(/Ainda não há notas vinculadas a este tópico/),
    ).toBeTruthy();
    expect(screen.getByText(/Nenhum recurso cadastrado/)).toBeTruthy();
  });

  it("shows a clear invalid-slug state for an API 400", async () => {
    installFetch(() =>
      Response.json({ code: "INVALID_TOPIC_SLUG" }, { status: 400 }),
    );

    await renderPage("typescript");

    expect(screen.getByRole("alert").textContent).toContain("Slug inválido");
  });

  it("shows a not-found state with a return link for an API 404", async () => {
    installFetch(() =>
      Response.json({ code: "TOPIC_NOT_FOUND" }, { status: 404 }),
    );

    await renderPage("missing-topic");

    expect(
      screen.getByRole("heading", { name: "Tópico não encontrado" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Voltar ao workspace/ }).getAttribute("href"),
    ).toBe("/");
  });

  it("masks a transient failure and retries through the API", async () => {
    const fetchMock = installFetch((_url, requestNumber) =>
      requestNumber === 1
        ? Response.json(
            { message: "SUPABASE_SECRET_KEY=must-not-render" },
            { status: 500 },
          )
        : Response.json(hub),
    );

    await renderPage("typescript");

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Não foi possível carregar o tópico.");
    expect(alert.textContent).not.toContain("must-not-render");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Tipos avançados")).toBeTruthy();
  });
});
