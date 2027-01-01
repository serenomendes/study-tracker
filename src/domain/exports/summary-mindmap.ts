import {
  extractTopicMarkers,
  normalizeResourceUrl,
  normalizeTopicSlug,
  type TopicResourceDto,
} from "../topics/topic-markers";

export type SummaryMindMapInput = {
  context: {
    kind: "playlist" | "topic";
    title: string;
    slug: string;
    referenceRoute: string;
  };
  lessons: Array<{
    title: string;
    position: number;
    notes: Array<{
      contentMarkdown: string;
      timestampSeconds: number | null;
      deepLinkUrl: string;
    }>;
  }>;
  relatedTopics: Array<{ slug: string; label: string }>;
  resources: TopicResourceDto[];
};

type ExportFilenames = {
  summary: string;
  mindMap: string;
};

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function oneLine(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
}

function escapeRootLabel(value: string): string {
  return oneLine(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/\(/g, "&#40;")
    .replace(/\)/g, "&#41;")
    .replace(/\[/g, "&#91;")
    .replace(/\]/g, "&#93;")
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;");
}

function escapeMindMapLabel(value: string): string {
  return oneLine(value)
    .replace(/&/g, "&amp;")
    .replace(/\(/g, "&#40;")
    .replace(/\)/g, "&#41;")
    .replace(/\[/g, "&#91;")
    .replace(/\]/g, "&#93;")
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;");
}

function stripCodeAndScripts(markdown: string): string {
  return markdown
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/`[^`]*`/g, " ");
}

function plainExcerpt(markdown: string, maxLength: number): string {
  return stripCodeAndScripts(markdown)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[`*_~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function sortedLessons(input: SummaryMindMapInput) {
  return [...input.lessons].sort(
    (left, right) =>
      left.position - right.position || compareText(left.title, right.title),
  );
}

function sortedNotes(
  notes: SummaryMindMapInput["lessons"][number]["notes"],
) {
  return [...notes].sort((left, right) => {
    if (left.timestampSeconds === null && right.timestampSeconds !== null) {
      return 1;
    }
    if (left.timestampSeconds !== null && right.timestampSeconds === null) {
      return -1;
    }
    if (
      left.timestampSeconds !== null &&
      right.timestampSeconds !== null &&
      left.timestampSeconds !== right.timestampSeconds
    ) {
      return left.timestampSeconds - right.timestampSeconds;
    }
    return compareText(
      oneLine(left.contentMarkdown),
      oneLine(right.contentMarkdown),
    );
  });
}

function sortedRelatedTopics(input: SummaryMindMapInput) {
  const topics = new Map<string, { slug: string; label: string }>();
  for (const topic of input.relatedTopics) {
    if (topic.slug && topic.label.trim() && !topics.has(topic.slug)) {
      topics.set(topic.slug, topic);
    }
  }
  return [...topics.values()].sort(
    (left, right) =>
      compareText(left.label, right.label) || compareText(left.slug, right.slug),
  );
}

function sortedResources(input: SummaryMindMapInput): TopicResourceDto[] {
  return [...input.resources].sort(
    (left, right) =>
      compareText(left.title, right.title) || compareText(left.kind, right.kind),
  );
}

function uniqueMarkers(input: SummaryMindMapInput) {
  const markers = new Map<
    string,
    ReturnType<typeof extractTopicMarkers>[number]
  >();

  for (const lesson of sortedLessons(input)) {
    for (const note of sortedNotes(lesson.notes)) {
      for (const marker of extractTopicMarkers(note.contentMarkdown)) {
        const key = `${marker.kind}:${marker.slug}`;
        if (!markers.has(key)) {
          markers.set(key, marker);
        }
      }
    }
  }

  return [...markers.values()].sort(
    (left, right) =>
      compareText(left.kind, right.kind) || compareText(left.slug, right.slug),
  );
}

function formatTimestamp(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? [hours, minutes, remainder]
        .map((part) => String(part).padStart(2, "0"))
        .join(":")
    : [minutes, remainder].map((part) => String(part).padStart(2, "0")).join(":");
}

function safeReferenceRoute(route: string): string {
  return route.startsWith("/") && !route.startsWith("//") && !/[\r\n]/.test(route)
    ? route
    : "/";
}

function safeLessonDeepLink(route: string): string | null {
  return route.startsWith("/lessons/") &&
    !route.startsWith("//") &&
    !/[\r\n<>]/.test(route)
    ? route
    : null;
}

function markdownResource(resource: TopicResourceDto): string {
  if (resource.kind === "article_link") {
    let cleanUrl: string | null = null;
    try {
      cleanUrl = normalizeResourceUrl(resource.url);
    } catch {
      cleanUrl = null;
    }
    const title = oneLine(resource.title);
    const link = cleanUrl ? `[${title}](${cleanUrl})` : `**${title}**`;
    const summary = resource.summary
      ? ` — ${plainExcerpt(resource.summary, 300)}`
      : "";
    return `- ${link}${summary}`;
  }

  const content = plainExcerpt(resource.contentMarkdown, 300);
  return content
    ? `- **${oneLine(resource.title)}** — ${content}`
    : `- **${oneLine(resource.title)}**`;
}

function mindMapResourceLabel(resource: TopicResourceDto): string {
  return escapeMindMapLabel(resource.title);
}

export function buildExportFilenames(
  context: SummaryMindMapInput["context"],
): ExportFilenames {
  const slug = normalizeTopicSlug(context.slug) || normalizeTopicSlug(context.title);
  const base = slug || (context.kind === "topic" ? "topico" : "workspace");
  return {
    summary: `${base}-resumo.md`,
    mindMap: `${base}-mapa-mental.mmd`,
  };
}

export function buildSummaryMarkdown(input: SummaryMindMapInput): string {
  const lines = [
    `# ${oneLine(input.context.title)}`,
    "",
    `Origem: ${safeReferenceRoute(input.context.referenceRoute)}`,
    "",
    "## Aulas",
  ];

  const lessons = sortedLessons(input);
  if (lessons.length === 0) {
    lines.push("", "Nenhuma aula ou nota carregada.");
  }

  for (const lesson of lessons) {
    lines.push("", `### ${oneLine(lesson.title)}`);
    const notes = sortedNotes(lesson.notes);
    if (notes.length === 0) {
      lines.push("", "- Nenhuma nota cadastrada nesta aula.");
      continue;
    }

    for (const note of notes) {
      const timestamp =
        note.timestampSeconds === null
          ? null
          : formatTimestamp(note.timestampSeconds);
      const deepLink = safeLessonDeepLink(note.deepLinkUrl);
      const timestampLabel =
        timestamp === null
          ? "**Nota geral**"
          : deepLink
            ? `[${timestamp}](${deepLink})`
            : timestamp;
      lines.push(
        "",
        `- ${timestampLabel} — ${oneLine(note.contentMarkdown)}`,
      );
    }
  }

  lines.push("", "## Marcadores");
  const markers = uniqueMarkers(input);
  if (markers.length === 0) {
    lines.push("", "Nenhum marcador encontrado.");
  } else {
    for (const marker of markers) {
      lines.push("", `- ${marker.kind === "topic" ? "#" : "@"}${marker.label}`);
    }
  }

  lines.push("", "## Tópicos correlatos");
  const relatedTopics = sortedRelatedTopics(input);
  if (relatedTopics.length === 0) {
    lines.push("", "Nenhum tópico correlato encontrado.");
  } else {
    for (const topic of relatedTopics) {
      lines.push(
        "",
        `- [${oneLine(topic.label)}](/topics/${encodeURIComponent(topic.slug)})`,
      );
    }
  }

  lines.push("", "## Recursos do tópico");
  const resources = sortedResources(input);
  if (resources.length === 0) {
    lines.push("", "Nenhum recurso cadastrado.");
  } else {
    for (const resource of resources) {
      lines.push("", markdownResource(resource));
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function buildMermaidMindMap(input: SummaryMindMapInput): string {
  const lines = [
    "mindmap",
    `  root(("${escapeRootLabel(input.context.title)}"))`,
    "    Aulas",
  ];

  const lessons = sortedLessons(input);
  if (lessons.length === 0) {
    lines.push("      Nenhuma aula carregada");
  }

  for (const lesson of lessons) {
    lines.push(`      ${escapeMindMapLabel(lesson.title)}`);
    const notes = sortedNotes(lesson.notes);
    if (notes.length === 0) {
      lines.push("        Nenhuma nota cadastrada");
      continue;
    }

    for (const note of notes) {
      const timestamp =
        note.timestampSeconds === null
          ? "Nota geral"
          : formatTimestamp(note.timestampSeconds);
      const excerpt = plainExcerpt(note.contentMarkdown, 120);
      lines.push(
        `        ${escapeMindMapLabel(
          excerpt ? `${timestamp} — ${excerpt}` : timestamp,
        )}`,
      );
      const markers = new Map<string, string>();
      for (const marker of extractTopicMarkers(note.contentMarkdown)) {
        const markerLabel = `${marker.kind === "topic" ? "#" : "@"}${marker.label}`;
        markers.set(`${marker.kind}:${marker.slug}`, markerLabel);
      }
      for (const marker of [...markers.entries()]
        .sort(([left], [right]) => compareText(left, right))
        .map(([, label]) => label)) {
        lines.push(`          ${escapeMindMapLabel(marker)}`);
      }
    }
  }

  const relatedTopics = sortedRelatedTopics(input);
  if (relatedTopics.length > 0) {
    lines.push("    Tópicos correlatos");
    for (const topic of relatedTopics) {
      lines.push(`      ${escapeMindMapLabel(topic.label)}`);
    }
  }

  const resources = sortedResources(input);
  if (resources.length > 0) {
    lines.push("    Recursos");
    for (const resource of resources) {
      lines.push(`      ${mindMapResourceLabel(resource)}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export function buildCombinedMarkdown(input: SummaryMindMapInput): string {
  const summary = buildSummaryMarkdown(input).trimEnd();
  const mindMap = buildMermaidMindMap(input).trimEnd();
  return `${summary}\n\n\`\`\`mermaid\n${mindMap}\n\`\`\`\n`;
}
