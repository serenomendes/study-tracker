import { describe, expect, it } from "vitest";
import {
  buildCombinedMarkdown,
  buildExportFilenames,
  buildMermaidMindMap,
  buildSummaryMarkdown,
} from "../../src/domain/exports/summary-mindmap";

type ExportNote = {
  id: string;
  contentMarkdown: string;
  timestampSeconds: number | null;
  deepLinkUrl: string;
};

type ExportInput = {
  context: {
    kind: "playlist" | "topic";
    title: string;
    slug: string;
    referenceRoute: string;
  };
  lessons: Array<{
    title: string;
    position: number;
    notes: ExportNote[];
  }>;
  relatedTopics: Array<{ slug: string; label: string }>;
  resources: Array<
    | {
        kind: "article_link";
        id: string;
        title: string;
        url: string;
        summary?: string | null;
        createdAt: string;
      }
    | {
        kind: "text_block";
        id: string;
        title: string;
        contentMarkdown: string;
        createdAt: string;
      }
  >;
};

const topicExport: ExportInput = {
  context: {
    kind: "topic",
    title: 'C++ "Álgebra (A)" & ação',
    slug: "c-algebra-a-acao",
    referenceRoute: "/topics/c-algebra-a-acao",
  },
  lessons: [
    {
      title: '2ª Aula: Matrizes (parte "B")',
      position: 2,
      notes: [
        {
          id: "internal-note-id-2",
          contentMarkdown: "Aplicar #Álgebra e @Marta. Repetir #Álgebra.",
          timestampSeconds: 3661,
          deepLinkUrl: "/lessons/lesson-2?t=3661",
        },
      ],
    },
    {
      title: '1ª Aula: "Base" (conceitos)',
      position: 1,
      notes: [
        {
          id: "internal-note-id-1",
          contentMarkdown:
            "Revisar #Álgebra e @Marta; ignorar `#inline`, https://example.com/#url e aluno@example.com.",
          timestampSeconds: 65,
          deepLinkUrl: "/lessons/lesson-1?t=65",
        },
        {
          id: "internal-note-id-general",
          contentMarkdown: "Nota geral para o tópico.",
          timestampSeconds: null,
          deepLinkUrl: "/lessons/lesson-1",
        },
      ],
    },
  ],
  relatedTopics: [{ slug: "matrizes", label: "Matrizes" }],
  resources: [
    {
      kind: "article_link",
      id: "internal-resource-id-article",
      title: 'Guia "Álgebra"',
      url: "https://docs.example.test/guide?utm_source=study#section",
      summary: "Referência introdutória.",
      createdAt: "2026-03-01T10:00:00.000Z",
    },
    {
      kind: "text_block",
      id: "internal-resource-id-text",
      title: "Síntese",
      contentMarkdown:
        "Resumo útil.\n\n```js\nalert('não incluir no mapa');\n```",
      createdAt: "2026-03-01T10:00:00.000Z",
    },
  ],
};

describe("deterministic summary and mind map export", () => {
  it("groups notes by lesson with clickable timestamps, deduplicated markers, related topics, and clean resources", () => {
    const markdown = buildSummaryMarkdown(topicExport);
    const repeated = buildSummaryMarkdown(topicExport);

    expect(markdown).toBe(repeated);
    expect(markdown).toContain('C++ "Álgebra (A)" & ação');
    expect(markdown).toContain("/topics/c-algebra-a-acao");
    expect(markdown).toContain("### 1ª Aula: \"Base\" (conceitos)");
    expect(markdown).toContain("### 2ª Aula: Matrizes (parte \"B\")");
    expect(markdown).toContain("[01:05](/lessons/lesson-1?t=65)");
    expect(markdown).toContain("[01:01:01](/lessons/lesson-2?t=3661)");
    expect(markdown).toContain("/lessons/lesson-1");

    const markerStart = markdown.indexOf("## Marcadores");
    const relatedStart = markdown.indexOf("## Tópicos correlatos");
    const markerSection = markdown.slice(markerStart, relatedStart);
    expect(markerSection.match(/#Álgebra/g)).toHaveLength(1);
    expect(markerSection.match(/@Marta/g)).toHaveLength(1);
    expect(markerSection).not.toContain("#inline");
    expect(markerSection).not.toContain("#url");
    expect(markerSection).not.toContain("aluno@example.com");

    expect(markdown).toContain("[Matrizes](/topics/matrizes)");
    expect(markdown).toContain("Guia \"Álgebra\"");
    expect(markdown).toContain("Referência introdutória.");
    expect(markdown).toContain("https://docs.example.test/guide");
    expect(markdown).not.toContain("utm_source");
    expect(markdown).not.toContain("#section");
    expect(markdown).toContain("Síntese");
    expect(markdown).not.toContain("internal-note-id");
    expect(markdown).not.toContain("internal-resource-id");
    expect(markdown).not.toContain("playlistId");
  });

  it("uses stable filenames derived from normalized context slugs", () => {
    const filenames = buildExportFilenames(topicExport.context);

    expect(filenames).toEqual({
      summary: "c-algebra-a-acao-resumo.md",
      mindMap: "c-algebra-a-acao-mapa-mental.mmd",
    });
    expect(filenames).toEqual(buildExportFilenames(topicExport.context));
  });

  it("creates a valid, stable Mermaid mindmap with clean hierarchy and escaped special characters", () => {
    const mermaid: string = buildMermaidMindMap(topicExport);
    const repeated: string = buildMermaidMindMap(topicExport);
    const lines: string[] = mermaid.trimEnd().split("\n");
    const rootLine = lines[1] ?? "";
    const firstLessonIndex = lines.findIndex((line) => line.includes("1ª Aula"));
    const secondLessonIndex = lines.findIndex((line) => line.includes("2ª Aula"));
    const firstNoteIndex = lines.findIndex((line) => line.includes("01:05"));

    expect(mermaid).toBe(repeated);
    expect(lines[0]).toBe("mindmap");
    expect(rootLine).toMatch(/^  root\(\(.+\)\)$/);
    expect(rootLine).toContain("C++");
    expect(rootLine).toContain("Álgebra");
    expect(rootLine).toContain("ação");
    expect((rootLine.match(/"/g) ?? []).length).toBe(2);
    expect((rootLine.match(/\(/g) ?? []).length).toBe(2);
    expect((rootLine.match(/\)/g) ?? []).length).toBe(2);
    expect(firstLessonIndex).toBeGreaterThan(1);
    expect(firstLessonIndex).toBeLessThan(secondLessonIndex);
    expect(firstNoteIndex).toBeGreaterThan(firstLessonIndex);
    expect(lines[firstNoteIndex]?.match(/^ */)?.[0].length).toBeGreaterThan(
      lines[firstLessonIndex]?.match(/^ */)?.[0].length ?? 0,
    );
    expect(mermaid).toContain("#Álgebra");
    expect(mermaid).toContain("@Marta");
    expect(mermaid).toContain("Guia \"Álgebra\"");
    expect(mermaid).toContain("Síntese");
    expect(mermaid).not.toContain("alert(");
    expect(mermaid).not.toContain("utm_source");
    expect(mermaid).not.toContain("internal-note-id");
    expect(mermaid).not.toContain("internal-resource-id");

    for (const line of lines.slice(1)) {
      const indentation = line.match(/^ */)?.[0].length ?? 0;
      expect(indentation).toBeGreaterThanOrEqual(2);
      expect(indentation % 2).toBe(0);
    }
  });

  it("combines the exact Markdown summary and Mermaid block for clipboard parity", () => {
    const summary = buildSummaryMarkdown(topicExport);
    const mermaid = buildMermaidMindMap(topicExport);

    expect(buildCombinedMarkdown(topicExport)).toBe(
      `${summary.trimEnd()}\n\n\`\`\`mermaid\n${mermaid.trimEnd()}\n\`\`\`\n`,
    );
  });

  it("keeps a deterministic, useful export for a loaded playlist or topic with no notes", () => {
    const emptyPlaylist: ExportInput = {
      context: {
        kind: "playlist",
        title: "Curso de biologia",
        slug: "curso-de-biologia",
        referenceRoute: "/",
      },
      lessons: [
        {
          title: "Aula sem notas",
          position: 0,
          notes: [],
        },
      ],
      relatedTopics: [],
      resources: [],
    };
    const emptyTopic: ExportInput = {
      ...topicExport,
      lessons: topicExport.lessons.map((lesson) => ({
        ...lesson,
        notes: [],
      })),
      relatedTopics: [],
      resources: [],
    };

    for (const input of [emptyPlaylist, emptyTopic]) {
      const summary = buildSummaryMarkdown(input);
      const mindMap = buildMermaidMindMap(input);

      expect(summary).toContain("Nenhuma nota");
      expect(mindMap).toMatch(/^mindmap\n  root\(\(.+\)\)$/m);
      expect(buildCombinedMarkdown(input)).toContain("```mermaid");
    }
  });
});
