export type TopicMarkerKind = "topic" | "mention";

export type TopicMarker = {
  kind: TopicMarkerKind;
  label: string;
  slug: string;
};

export type TopicDto = {
  slug: string;
  label: string;
  markerType?: TopicMarkerKind;
};

export type TopicNoteDto = {
  id: string;
  contentMarkdown: string;
  lessonId: string;
  lessonTitle: string;
  playlistId: string;
  timestampSeconds: number | null;
  deepLinkUrl: string;
};

export type ArticleLinkResourceDto = {
  id: string;
  kind: "article_link";
  title: string;
  url: string;
  summary?: string | null;
  createdAt: string;
};

export type TextBlockResourceDto = {
  id: string;
  kind: "text_block";
  title: string;
  contentMarkdown: string;
  createdAt: string;
};

export type TopicResourceDto =
  | ArticleLinkResourceDto
  | TextBlockResourceDto;

export type TopicHubDto = {
  topic: TopicDto;
  notes: TopicNoteDto[];
  resources: TopicResourceDto[];
  relatedTopics: TopicDto[];
};

export type ArticleLinkResourceInput = {
  kind: "article_link";
  title?: string;
  url: string;
  summary?: string;
};

export type TextBlockResourceInput = {
  kind: "text_block";
  title?: string;
  contentMarkdown: string;
};

export type TopicResourceInput =
  | ArticleLinkResourceInput
  | TextBlockResourceInput;

function stripCode(markdown: string): string {
  let fence: { character: string; length: number } | null = null;
  const lines: string[] = [];

  for (const line of markdown.split(/\r?\n/)) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.character &&
        fenceMatch[1].length >= fence.length &&
        /^\s*(?:`+|~+)\s*$/.test(line)
      ) {
        fence = null;
      }
      lines.push("");
      continue;
    }

    if (fenceMatch) {
      fence = {
        character: fenceMatch[1][0],
        length: fenceMatch[1].length,
      };
      lines.push("");
      continue;
    }

    lines.push(line);
  }

  return lines.join("\n").replace(/(`+)[\s\S]*?\1/g, " ");
}

export function normalizeTopicSlug(label: string): string {
  return label
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

export function extractTopicMarkers(markdown: string): TopicMarker[] {
  const text = stripCode(markdown)
    .replace(/\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi, " ")
    .replace(
      /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
      " ",
    );
  const markers: TopicMarker[] = [];
  const markerPattern =
    /(^|[^\p{L}\p{N}_])([#@])([\p{L}\p{N}_-]+)/gu;

  for (const match of text.matchAll(markerPattern)) {
    const label = match[3];
    const slug = normalizeTopicSlug(label);
    if (slug) {
      markers.push({
        kind: match[2] === "#" ? "topic" : "mention",
        label,
        slug,
      });
    }
  }

  return markers;
}

const trackingParameterNames = new Set([
  "dclid",
  "fbclid",
  "gclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "msclkid",
  "ref",
  "ref_src",
  "twclid",
]);

export function normalizeResourceUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("A valid HTTP(S) URL is required.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only HTTP(S) resource URLs are allowed.");
  }

  url.hostname = url.hostname.toLowerCase();
  url.hash = "";

  for (const name of [...url.searchParams.keys()]) {
    if (
      name.toLowerCase().startsWith("utm_") ||
      trackingParameterNames.has(name.toLowerCase())
    ) {
      url.searchParams.delete(name);
    }
  }

  return url.toString();
}
