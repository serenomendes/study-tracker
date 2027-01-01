// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TopicResourcesPanel from "../../src/components/workspace/topic-resources-panel";

const createdAt = "2026-12-31T12:00:00.000Z";

function installFetch(
  implementation: (body: Record<string, unknown>) => Response | Promise<Response>,
) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    return implementation(JSON.parse(String(init?.body)) as Record<string, unknown>);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TopicResourcesPanel", () => {
  it("adds an article link with an optional summary and no required title", async () => {
    const fetchMock = installFetch(() =>
      Response.json(
        {
          item: {
            id: "article-1",
            kind: "article_link",
            title: "example.com",
            url: "https://example.com/guide",
            summary: "Referência curta sobre o assunto.",
            createdAt,
          },
        },
        { status: 201 },
      ),
    );

    render(<TopicResourcesPanel slug="typescript" resources={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Link de artigo" }));
    fireEvent.change(screen.getByLabelText("URL do artigo"), {
      target: { value: "https://example.com/guide" },
    });
    fireEvent.change(screen.getByLabelText("Resumo (opcional)"), {
      target: { value: "Referência curta sobre o assunto." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar recurso" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/topics/typescript/resources",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          kind: "article_link",
          url: "https://example.com/guide",
          summary: "Referência curta sobre o assunto.",
        }),
      }),
    );
    expect(await screen.findByText("example.com")).toBeTruthy();
    expect(screen.getByText("Referência curta sobre o assunto.")).toBeTruthy();
  });

  it("adds a text block with required Markdown and optional title", async () => {
    const fetchMock = installFetch(() =>
      Response.json(
        {
          item: {
            id: "text-1",
            kind: "text_block",
            title: "Bloco de texto",
            contentMarkdown: "Uma síntese curta.",
            createdAt,
          },
        },
        { status: 201 },
      ),
    );

    render(<TopicResourcesPanel slug="typescript" resources={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Bloco de texto" }));
    fireEvent.change(screen.getByLabelText("Conteúdo em Markdown"), {
      target: { value: "Uma síntese curta." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar recurso" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/topics/typescript/resources",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          kind: "text_block",
          contentMarkdown: "Uma síntese curta.",
        }),
      }),
    );
    expect(await screen.findByText("Uma síntese curta.")).toBeTruthy();
  });

  it("announces URL deduplication and keeps only the returned existing resource", async () => {
    installFetch(() =>
      Response.json({
        item: {
          id: "article-existing",
          kind: "article_link",
          title: "Docs",
          url: "https://example.com/docs",
          summary: null,
          createdAt,
        },
      }),
    );

    render(<TopicResourcesPanel slug="typescript" resources={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Link de artigo" }));
    fireEvent.change(screen.getByLabelText("URL do artigo"), {
      target: { value: "https://example.com/docs?utm_source=course" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar recurso" }));

    expect(
      await screen.findByText("Este link já está cadastrado neste tópico."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Docs" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Docs" })).toHaveLength(1);
  });

  it("renders article links with safe external-link attributes", () => {
    render(
      <TopicResourcesPanel
        slug="typescript"
        resources={[
          {
            id: "article-safe",
            kind: "article_link",
            title: "Documentação",
            url: "https://example.com/docs",
            summary: null,
            createdAt,
          },
        ]}
      />,
    );

    const link = screen.getByRole("link", { name: "Documentação" });
    expect(link.getAttribute("href")).toBe("https://example.com/docs");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });
});
