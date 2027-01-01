"use client";

import { useState, type FormEvent } from "react";
import type { TopicResourceDto } from "../../domain/topics/topic-markers";
import styles from "./topic-hub.module.css";

type Props = {
  slug: string;
  resources: TopicResourceDto[];
  onResourcesChange?: (resources: TopicResourceDto[]) => void;
};

type ResourceMode = "article_link" | "text_block";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTopicResource(value: unknown): value is TopicResourceDto {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    typeof value.createdAt !== "string"
  ) {
    return false;
  }

  if (value.kind === "article_link") {
    return (
      typeof value.url === "string" &&
      (value.summary === undefined ||
        value.summary === null ||
        typeof value.summary === "string")
    );
  }
  return value.kind === "text_block" && typeof value.contentMarkdown === "string";
}

function validateArticleUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export default function TopicResourcesPanel({
  slug,
  resources,
  onResourcesChange,
}: Props) {
  const [items, setItems] = useState(resources);
  const [mode, setMode] = useState<ResourceMode>("article_link");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [contentMarkdown, setContentMarkdown] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submitResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) {
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedSummary = summary.trim();
    const trimmedContent = contentMarkdown.trim();
    let payload: Record<string, string>;

    if (mode === "article_link") {
      if (!validateArticleUrl(url)) {
        setError("Informe uma URL HTTP ou HTTPS válida.");
        setNotice(null);
        return;
      }
      payload = {
        kind: "article_link",
        url: url.trim(),
        ...(trimmedTitle ? { title: trimmedTitle } : {}),
        ...(trimmedSummary ? { summary: trimmedSummary } : {}),
      };
    } else {
      if (!trimmedContent) {
        setError("Escreva o conteúdo do bloco de texto.");
        setNotice(null);
        return;
      }
      payload = {
        kind: "text_block",
        contentMarkdown: trimmedContent,
        ...(trimmedTitle ? { title: trimmedTitle } : {}),
      };
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/topics/${encodeURIComponent(slug)}/resources`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        throw new Error("Topic resource request failed");
      }

      const body: unknown = await response.json();
      if (!isRecord(body) || !isTopicResource(body.item)) {
        throw new Error("Invalid topic resource response");
      }

      const item = body.item;
      const updated = items.some((existing) => existing.id === item.id)
        ? items.map((existing) =>
              existing.id === item.id ? item : existing,
          )
        : [item, ...items];
      setItems(updated);
      onResourcesChange?.(updated);
      if (response.status === 200) {
        setNotice("Este link já está cadastrado neste tópico.");
      } else {
        setNotice("Recurso adicionado ao tópico.");
      }
      setUrl("");
      setTitle("");
      setSummary("");
      setContentMarkdown("");
    } catch {
      setError("Não foi possível salvar o recurso. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.section} aria-labelledby="topic-resources-heading">
      <div className={styles.sectionHeader}>
        <div>
          <p className={styles.eyebrow}>REFERÊNCIAS DO TÓPICO</p>
          <h2 id="topic-resources-heading">Recursos</h2>
        </div>
        <span className={styles.countBadge}>{items.length}</span>
      </div>

      {items.length === 0 ? (
        <p className={styles.emptyState}>Nenhum recurso cadastrado ainda.</p>
      ) : (
        <ul className={styles.resourceList}>
          {items.map((item) => (
            <li className={styles.resourceCard} key={item.id}>
              <div className={styles.resourceTitleRow}>
                <span className={styles.resourceKind}>
                  {item.kind === "article_link" ? "Artigo" : "Bloco de texto"}
                </span>
                {item.kind === "article_link" ? (
                  <a
                    className={styles.resourceLink}
                    href={item.url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {item.title}
                  </a>
                ) : (
                  <strong>{item.title}</strong>
                )}
              </div>
              {item.kind === "article_link" && item.summary && (
                <p className={styles.resourceSummary}>{item.summary}</p>
              )}
              {item.kind === "text_block" && (
                <p className={styles.resourceSummary}>{item.contentMarkdown}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      <form className={styles.resourceForm} onSubmit={(event) => void submitResource(event)}>
        <div className={styles.formHeading}>
          <h3>Adicionar recurso</h3>
          <div className={styles.modeTabs} role="group" aria-label="Tipo de recurso">
            <button
              type="button"
              aria-pressed={mode === "article_link"}
              className={mode === "article_link" ? styles.modeTabActive : styles.modeTab}
              onClick={() => {
                setMode("article_link");
                setError(null);
                setNotice(null);
              }}
            >
              Link de artigo
            </button>
            <button
              type="button"
              aria-pressed={mode === "text_block"}
              className={mode === "text_block" ? styles.modeTabActive : styles.modeTab}
              onClick={() => {
                setMode("text_block");
                setError(null);
                setNotice(null);
              }}
            >
              Bloco de texto
            </button>
          </div>
        </div>

        <label className={styles.field}>
          <span>Título (opcional)</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={180}
          />
        </label>

        {mode === "article_link" ? (
          <>
            <label className={styles.field}>
              <span>URL do artigo</span>
              <input
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://..."
                required
              />
            </label>
            <label className={styles.field}>
              <span>Resumo (opcional)</span>
              <textarea
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                rows={3}
                maxLength={2000}
              />
            </label>
          </>
        ) : (
          <label className={styles.field}>
            <span>Conteúdo em Markdown</span>
            <textarea
              value={contentMarkdown}
              onChange={(event) => setContentMarkdown(event.target.value)}
              rows={5}
              required
            />
          </label>
        )}

        {error && <p className={styles.formError} role="alert">{error}</p>}
        {notice && <p className={styles.formNotice} role="status">{notice}</p>}
        <button className={styles.primaryButton} type="submit" disabled={saving}>
          {saving ? "Salvando…" : "Adicionar recurso"}
        </button>
      </form>
    </section>
  );
}
