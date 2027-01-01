import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readWorkspaceFile(path: string) {
  return readFileSync(`${process.cwd()}/${path}`, "utf8");
}

describe("Aprendendo Tecnologia design system", () => {
  it("loads the official light-surface and brand tokens globally", () => {
    const styles = readWorkspaceFile("src/app/globals.css");

    expect(styles).toMatch(/--brand-ink\s*:\s*#002537/i);
    expect(styles).toMatch(/--brand-primary\s*:\s*#066e9a/i);
    expect(styles).toMatch(/--brand-accent\s*:\s*#54c3f0/i);
    expect(styles).toMatch(/--surface-canvas\s*:\s*#f7fafc/i);
    expect(styles).toMatch(/--surface-card\s*:\s*#ffffff/i);
    expect(styles).toMatch(/--surface-subtle\s*:\s*#ebf3f7/i);
    expect(styles).toMatch(/--border-subtle\s*:\s*#cbdce6/i);
  });

  it("uses the official tokens for the workspace and topic hub surfaces", () => {
    const workspaceStyles = readWorkspaceFile(
      "src/components/workspace/workspace-shell.module.css",
    );
    const topicHubStyles = readWorkspaceFile(
      "src/components/workspace/topic-hub.module.css",
    );

    expect(workspaceStyles).toContain("var(--brand-ink)");
    expect(workspaceStyles).toContain("var(--brand-primary)");
    expect(workspaceStyles).toContain("var(--surface-card)");
    expect(workspaceStyles).toContain("var(--border-subtle)");
    expect(topicHubStyles).toContain("var(--brand-accent)");
    expect(topicHubStyles).toContain("var(--surface-card)");
    expect(topicHubStyles).toContain("var(--border-subtle)");
  });

  it("loads Kanit with the requested weights and applies it to the document", () => {
    const layout = readWorkspaceFile("src/app/layout.tsx");

    expect(layout).toMatch(
      /import\s*\{\s*Kanit\s*\}\s*from\s*["']next\/font\/google["']/,
    );
    expect(layout).toMatch(
      /weight:\s*\[\s*["']300["']\s*,\s*["']400["']\s*,\s*["']600["']\s*\]/,
    );
    expect(layout).toMatch(
      /style:\s*\[\s*["']italic["']\s*,\s*["']normal["']\s*\]/,
    );
    expect(layout).toContain('variable: "--font-kanit"');
    expect(layout).toMatch(/className=\{`[^`]*kanit\.variable/);
  });
});
