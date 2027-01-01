"use client";

import { useId, useState } from "react";
import {
  buildCombinedMarkdown,
  buildExportFilenames,
  buildMermaidMindMap,
  buildSummaryMarkdown,
  type SummaryMindMapInput,
} from "../../domain/exports/summary-mindmap";
import styles from "./summary-export-menu.module.css";

type Props = {
  input: SummaryMindMapInput | null;
};

function hasExportableData(input: SummaryMindMapInput | null): boolean {
  if (!input) {
    return false;
  }
  if (input.context.kind === "topic") {
    return (
      input.lessons.some((lesson) => lesson.notes.length > 0) ||
      input.resources.length > 0
    );
  }
  return input.lessons.length > 0;
}

export default function SummaryExportMenu({ input }: Props) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const popoverId = useId();
  const available = hasExportableData(input);
  const unavailableMessage = "Exportação indisponível: não há dados para exportar.";

  function downloadFile(kind: "summary" | "mindMap") {
    if (!input || !available) {
      setFeedback(unavailableMessage);
      return;
    }

    const filenames = buildExportFilenames(input.context);
    const isSummary = kind === "summary";
    let objectUrl: string | null = null;
    let anchor: HTMLAnchorElement | null = null;

    try {
      const contents = isSummary
        ? buildSummaryMarkdown(input)
        : buildMermaidMindMap(input);
      const blob = new Blob([contents], {
        type: isSummary
          ? "text/markdown;charset=utf-8"
          : "text/plain;charset=utf-8",
      });
      objectUrl = URL.createObjectURL(blob);
      anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = isSummary ? filenames.summary : filenames.mindMap;
      anchor.hidden = true;
      document.body.append(anchor);
      anchor.click();
      setFeedback(
        isSummary ? "Resumo .md baixado" : "Mapa .mmd baixado",
      );
    } catch {
      setFeedback(
        isSummary
          ? "Não foi possível baixar o resumo."
          : "Não foi possível baixar o mapa mental.",
      );
    } finally {
      anchor?.remove();
      if (objectUrl) {
        const urlToRevoke = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 0);
      }
    }
  }

  async function copyCombined() {
    if (!input || !available) {
      setFeedback(unavailableMessage);
      return;
    }

    if (!navigator.clipboard?.writeText) {
      setFeedback("Não foi possível copiar: área de transferência indisponível.");
      return;
    }

    try {
      await navigator.clipboard.writeText(buildCombinedMarkdown(input));
      setFeedback("Copiado");
    } catch {
      setFeedback("Não foi possível copiar: área de transferência indisponível.");
    }
  }

  return (
    <div className={styles.root}>
      <button
        className={styles.trigger}
        type="button"
        disabled={!available}
        aria-disabled={!available}
        aria-expanded={open && available}
        aria-controls={popoverId}
        aria-haspopup="true"
        title={available ? undefined : unavailableMessage}
        onClick={() => {
          if (!available) {
            setFeedback(unavailableMessage);
            return;
          }
          setFeedback("");
          setOpen((current) => !current);
        }}
      >
        Exportar Resumo &amp; Mapa Mental
      </button>
      {open && available && (
        <div
          className={styles.popover}
          id={popoverId}
          role="group"
          aria-label="Opções de exportação"
        >
          <button
            className={styles.action}
            type="button"
            onClick={() => downloadFile("summary")}
          >
            Baixar Resumo (.md)
          </button>
          <button
            className={styles.action}
            type="button"
            onClick={() => downloadFile("mindMap")}
          >
            Baixar Mapa Mental (.mmd)
          </button>
          <button
            className={styles.action}
            type="button"
            onClick={() => void copyCombined()}
          >
            Copiar Resumo + Mapa
          </button>
        </div>
      )}
      <p className={styles.feedback} role="status" aria-live="polite">
        {feedback || (!available ? unavailableMessage : "")}
      </p>
    </div>
  );
}
