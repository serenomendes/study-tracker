import { describe, expect, it } from "vitest";
import {
  extractTopicMarkers,
  normalizeResourceUrl,
  normalizeTopicSlug,
} from "../../src/domain/topics/topic-markers";

describe("topic markers", () => {
  it("extracts topic and mention markers in source order and preserves labels", () => {
    expect(
      extractTopicMarkers("Revisar #TypeScript e consultar @Ada-Lovelace."),
    ).toEqual([
      { kind: "topic", label: "TypeScript", slug: "typescript" },
      { kind: "mention", label: "Ada-Lovelace", slug: "ada-lovelace" },
    ]);
  });

  it("ignores markers inside URLs, email addresses, inline code and fenced code", () => {
    const markdown = [
      "Link https://example.com/#url-topic/@url-mention?x=1",
      "Email pessoa@example.com.",
      "Inline `#inline-topic @inline-mention`.",
      "```md",
      "#fenced-topic @fenced-mention",
      "```",
    ].join("\n");

    expect(extractTopicMarkers(markdown)).toEqual([]);
  });

  it("normalizes slugs without accents or case while retaining word boundaries", () => {
    expect(normalizeTopicSlug("  Álgebra Linear & MÉTODOS  ")).toBe(
      "algebra-linear-metodos",
    );
  });

  it("removes tracking parameters and fragments and lowercases the host", () => {
    expect(
      normalizeResourceUrl(
        "HTTPS://Example.COM/guia?utm_source=news&id=42&fbclid=click#capitulo",
      ),
    ).toBe("https://example.com/guia?id=42");
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,hello",
    "file:///tmp/notes.txt",
    "ftp://example.com/guia",
  ])("rejects non-HTTP(S) URL %s", (url) => {
    expect(() => normalizeResourceUrl(url)).toThrow();
  });
});
