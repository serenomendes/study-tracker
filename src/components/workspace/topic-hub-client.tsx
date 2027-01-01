"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SummaryMindMapInput } from "../../domain/exports/summary-mindmap";
import type {
  TopicHubDto,
  TopicMarkerKind,
} from "../../domain/topics/topic-markers";
import TopicResourcesPanel from "./topic-resources-panel";
import SummaryExportMenu from "./summary-export-menu";
import styles from "./topic-hub.module.css";

export type TopicHubInitialResult =
  | { kind: "ready"; data: TopicHubDto }
  | { kind: "invalid" }
  | { kind: "not_found" }
  | { kind: "error" };

type Props = {
  slug: string;
  initialResult: TopicHubInitialResult;
};

function markerLabel(markerType: TopicMarkerKind): string {
  return markerType === "topic" ? "#" : "@";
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

function previewMarkdown(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/[`*_~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function statusFromResponse(response: Response): TopicHubInitialResult | null {
  if (response.status === 400) {
    return { kind: "invalid" };
  }
  if (response.status === 404) {
    return { kind: "not_found" };
  }
  return response.ok ? null : { kind: "error" };
}

function buildTopicExportInput(
  data: TopicHubDto,
  resources: TopicHubDto["resources"],
  slug: string,
): SummaryMindMapInput {
  const groupedLessons = new Map<
    string,
    SummaryMindMapInput["lessons"][number]
  >();

  for (const note of data.notes) {
    let lesson = groupedLessons.get(note.lessonId);
    if (!lesson) {
      lesson = { title: note.lessonTitle, position: 0, notes: [] };
      groupedLessons.set(note.lessonId, lesson);
    }
    lesson.notes.push({
      contentMarkdown: note.contentMarkdown,
      timestampSeconds: note.timestampSeconds,
      deepLinkUrl: note.deepLinkUrl,
    });
  }

  const lessons = [...groupedLessons.values()]
    .sort((left, right) =>
      left.title < right.title ? -1 : left.title > right.title ? 1 : 0,
    )
    .map((lesson, position) => ({ ...lesson, position }));

  return {
    context: {
      kind: "topic",
      title: data.topic.label,
      slug,
      referenceRoute: `/topics/${encodeURIComponent(data.topic.slug)}`,
    },
    lessons,
    relatedTopics: data.relatedTopics.map(({ slug: relatedSlug, label }) => ({
      slug: relatedSlug,
      label,
    })),
    resources,
  };
}

export default function TopicHubClient({ slug, initialResult }: Props) {
  const [result, setResult] = useState(initialResult);
  const [resources, setResources] = useState(
    initialResult.kind === "ready" ? initialResult.data.resources : [],
  );
  const [retrying, setRetrying] = useState(false);
  const exportInput = useMemo(
    () =>
      result.kind === "ready"
        ? buildTopicExportInput(result.data, resources, slug)
        : null,
    [result, resources, slug],
  );

  async function retryLoad() {
    if (!slug || retrying) {
      return;
    }

    setRetrying(true);
    try {
      const response = await fetch(
        `/api/topics/${encodeURIComponent(slug)}`,
        { cache: "no-store" },
      );
      const status = statusFromResponse(response);
      if (status) {
        setResult(status);
        return;
      }

      const data: TopicHubDto = await response.json();
      setResult({ kind: "ready", data });
      setResources(data.resources);
    } catch {
      setResult({ kind: "error" });
    } finally {
      setRetrying(false);
    }
  }

  if (result.kind === "invalid") {
    return (
      <main className={styles.page}>
        <section className={styles.statusCard} role="alert">
          <h1>Slug inválido</h1>
          <p>O endereço do tópico não é válido.</p>
          <Link className={styles.secondaryButton} href="/">
            Voltar ao workspace
          </Link>
        </section>
      </main>
    );
  }

  if (result.kind === "not_found") {
    return (
      <main className={styles.page}>
        <section className={styles.statusCard}>
          <h1>Tópico não encontrado</h1>
          <p>Este tópico ainda não existe ou não possui conteúdo disponível.</p>
          <Link className={styles.secondaryButton} href="/">
            Voltar ao workspace
          </Link>
        </section>
      </main>
    );
  }

  if (result.kind === "error") {
    return (
      <main className={styles.page}>
        <section className={styles.statusCard} role="alert">
          <h1>Erro ao carregar o tópico</h1>
          <p>Não foi possível carregar o tópico. Tente novamente.</p>
          <button
            className={styles.primaryButton}
            type="button"
            disabled={retrying}
            onClick={() => void retryLoad()}
          >
            {retrying ? "Tentando novamente…" : "Tentar novamente"}
          </button>
        </section>
      </main>
    );
  }

  const { topic, notes, relatedTopics } = result.data;
  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <Link className={styles.backLink} href="/">
          ← Workspace
        </Link>
        <div className={styles.titleRow}>
          <div>
            <p className={styles.eyebrow}>HUB DE TÓPICOS · ZERO-IA</p>
            <h1>{topic.label}</h1>
          </div>
          {topic.markerType && (
            <span className={styles.markerBadge} aria-label="Tipo de marcador">
              {markerLabel(topic.markerType)}
            </span>
          )}
          <SummaryExportMenu input={exportInput} />
        </div>
        <div className={styles.counts} aria-label="Contagens do tópico">
          <span>{notes.length} {notes.length === 1 ? "nota" : "notas"}</span>
          <span>{resources.length} {resources.length === 1 ? "recurso" : "recursos"}</span>
        </div>
      </header>

      <section className={styles.section} aria-labelledby="topic-notes-heading">
        <div className={styles.sectionHeader}>
          <div>
            <p className={styles.eyebrow}>CONHECIMENTO DA TRILHA</p>
            <h2 id="topic-notes-heading">Notas vinculadas</h2>
          </div>
          <span className={styles.countBadge}>{notes.length}</span>
        </div>
        {notes.length === 0 ? (
          <div className={styles.emptyState}>
            Ainda não há notas vinculadas a este tópico. Adicione marcadores # ou @
            a uma nota para encontrá-las aqui.
          </div>
        ) : (
          <div className={styles.noteList}>
            {notes.map((note) => (
              <Link
                className={styles.noteCard}
                href={note.deepLinkUrl}
                key={note.id}
                aria-label={`Abrir nota: ${note.lessonTitle}`}
              >
                <div className={styles.noteMeta}>
                  {note.timestampSeconds !== null && note.timestampSeconds > 0 && (
                    <span className={styles.timestamp}>
                      {formatTimestamp(note.timestampSeconds)}
                    </span>
                  )}
                  <span>{note.lessonTitle}</span>
                </div>
                <p className={styles.notePreview}>
                  {previewMarkdown(note.contentMarkdown) || "Nota sem prévia."}
                </p>
                <span className={styles.sourceLabel}>
                  Trilha · {note.playlistId}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className={styles.section} aria-labelledby="related-topics-heading">
        <div className={styles.sectionHeader}>
          <div>
            <p className={styles.eyebrow}>INTERSEÇÃO DE NOTAS</p>
            <h2 id="related-topics-heading">Tópicos correlatos</h2>
          </div>
        </div>
        {relatedTopics.length === 0 ? (
          <p className={styles.mutedText}>Nenhum tópico correlato encontrado.</p>
        ) : (
          <div className={styles.relatedList}>
            {relatedTopics.map((related) => (
              <Link
                className={styles.relatedBadge}
                href={`/topics/${encodeURIComponent(related.slug)}`}
                key={related.slug}
                aria-label={`Abrir tópico relacionado: ${related.label}`}
              >
                {related.label}
              </Link>
            ))}
          </div>
        )}
      </section>

      <TopicResourcesPanel
        slug={slug}
        resources={resources}
        onResourcesChange={setResources}
      />
    </main>
  );
}
