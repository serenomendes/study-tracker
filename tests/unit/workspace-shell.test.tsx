// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  ConflictBanner,
  ResourceDock,
  SourceBadge,
} from "../../src/components/workspace/workspace-components";

afterEach(cleanup);

describe("ResourceDock", () => {
  it("switches tabs and updates the contextual panel", () => {
    render(<ResourceDock />);

    const formulasTab = screen.getByRole("tab", { name: "Fórmulas" });
    const sourcesTab = screen.getByRole("tab", { name: "Fontes" });

    expect(formulasTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Nenhuma fórmula salva")).toBeTruthy();

    fireEvent.click(sourcesTab);

    expect(sourcesTab.getAttribute("aria-selected")).toBe("true");
    expect(formulasTab.getAttribute("aria-selected")).toBe("false");
    expect(screen.getByText("Sua biblioteca começa aqui")).toBeTruthy();
  });
});

describe("SourceBadge", () => {
  it.each([
    ["submitted", "Enviado"],
    ["indexing", "Indexando"],
    ["ready", "Pronto p/ RAG"],
    ["failed", "Falha"],
  ] as const)("shows the %s state", (status, label) => {
    render(<SourceBadge status={status} scope="Playlist" />);

    expect(screen.getByRole(status === "failed" ? "alert" : "status").textContent)
      .toContain(label);
    expect(screen.getByText("Playlist")).toBeTruthy();
  });

  it("shows loading, empty, and error states accessibly", () => {
    const { rerender } = render(<SourceBadge status="loading" />);
    expect(screen.getByRole("status").textContent).toContain("Carregando fonte");

    rerender(<SourceBadge status="empty" />);
    expect(screen.getByRole("status").textContent).toContain("Sem fonte");

    rerender(<SourceBadge status="error" />);
    expect(screen.getByRole("alert").textContent).toContain("Falha");
  });
});

describe("ConflictBanner", () => {
  it("shows an existing-playlist action for a 409 ALREADY_EXISTS response", () => {
    const onOpenPlaylist = vi.fn();
    render(
      <ConflictBanner
        status={409}
        code="ALREADY_EXISTS"
        playlistId="playlist-42"
        playlistTitle="Biologia para ENEM"
        onOpenPlaylist={onOpenPlaylist}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "Biologia para ENEM",
    );
    fireEvent.click(screen.getByRole("button", { name: "Abrir playlist" }));
    expect(onOpenPlaylist).toHaveBeenCalledWith("playlist-42");
  });

  it("does not render a conflict for other responses", () => {
    const { container } = render(
      <ConflictBanner status={500} code="INTERNAL_ERROR" />,
    );
    expect(container.firstChild).toBeNull();
  });
});
