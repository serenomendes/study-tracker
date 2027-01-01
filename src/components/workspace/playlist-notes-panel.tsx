"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { parseTimestampInput } from "../../domain/notes/lesson-notes";
import { extractTopicMarkers } from "../../domain/topics/topic-markers";
import TopicMarkerLinks from "./topic-marker-links";
import styles from "./workspace-shell.module.css";

type PlaylistNote = {
  id: string;
  lessonId: string;
  lessonTitle: string;
  lessonPosition: number;
  contentMd: string;
  timestampSeconds: number | null;
  createdAt: string;
  updatedAt: string;
  deepLinkUrl: string;
};

type CreatedLessonNote = {
  id: string;
  lessonId: string;
  contentMd: string;
  timestampSeconds: number | null;
  createdAt: string;
  updatedAt: string;
};

type PlaylistNotesResponse = {
  playlistId: string;
  scope: "playlist" | "lesson";
  totalCount: number;
  items: PlaylistNote[];
};

type PlaylistNotesLoadResult = {
  requestKey: string;
  state: "ready" | "error";
  notes: PlaylistNote[];
  totalCount: number;
  error: string | null;
};

type Props = {
  mode?: "lesson" | "playlist";
  playlistId: string | null;
  lessonId: string | null;
  lessonTitle: string | null;
  lessonPosition: number | null;
  lessonNoteCount: number;
  lessonNotes?: Array<
    Pick<
      PlaylistNote,
      "id" | "contentMd" | "timestampSeconds" | "createdAt" | "updatedAt"
    >
  >;
  lessonNotesState?: "idle" | "loading" | "ready" | "error";
  lessonNotesError?: string | null;
  noteActionBusy?: boolean;
  activeNoteId?: string | null;
  playerError: "embed_blocked" | "api_unavailable" | null;
  pauseAndCaptureTimestamp: () => number | null;
  onSeekNote: (note: PlaylistNote) => void;
  onEditNote?: (noteId: string) => void;
  onDeleteNote?: (noteId: string) => void;
  onRetryLessonNotes?: () => void;
  onNoteCreated: (note: CreatedLessonNote) => void;
};

function PlaylistNoteOpenButton({
  lessonTitle,
  deepLinkUrl,
}: {
  lessonTitle: string;
  deepLinkUrl: string;
}) {
  const router = useRouter();
  return (
    <button
      className={styles.playlistNoteOpen}
      type="button"
      aria-label={`Abrir nota: ${lessonTitle}`}
      onClick={() => router.push(deepLinkUrl)}
    >
      Abrir aula <span aria-hidden="true">↗</span>
    </button>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function parsePlaylistNote(value: unknown): PlaylistNote {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.lessonId !== "string" ||
    typeof value.lessonTitle !== "string" ||
    !isNonNegativeInteger(value.lessonPosition) ||
    typeof value.contentMd !== "string" ||
    (value.timestampSeconds !== null &&
      !isNonNegativeInteger(value.timestampSeconds)) ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string" ||
    typeof value.deepLinkUrl !== "string" ||
    !value.deepLinkUrl.startsWith(
      `/lessons/${encodeURIComponent(value.lessonId)}`,
    )
  ) {
    throw new Error("Invalid playlist note response");
  }

  return {
    id: value.id,
    lessonId: value.lessonId,
    lessonTitle: value.lessonTitle,
    lessonPosition: value.lessonPosition,
    contentMd: value.contentMd,
    timestampSeconds: value.timestampSeconds,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    deepLinkUrl: value.deepLinkUrl,
  };
}

function parsePlaylistNotesResponse(
  value: unknown,
  playlistId: string,
  expectedScope: "playlist" | "lesson",
): PlaylistNotesResponse {
  if (
    !isRecord(value) ||
    value.playlistId !== playlistId ||
    value.scope !== expectedScope ||
    !isNonNegativeInteger(value.totalCount) ||
    !Array.isArray(value.items)
  ) {
    throw new Error("Invalid playlist notes response");
  }

  return {
    playlistId,
    scope: expectedScope,
    totalCount: value.totalCount,
    items: value.items.map(parsePlaylistNote),
  };
}

function parseCreatedLessonNote(
  value: unknown,
  lessonId: string,
): CreatedLessonNote {
  if (
    !isRecord(value) ||
    !isRecord(value.item) ||
    value.item.lessonId !== lessonId ||
    typeof value.item.id !== "string" ||
    typeof value.item.contentMd !== "string" ||
    (value.item.timestampSeconds !== null &&
      !isNonNegativeInteger(value.item.timestampSeconds)) ||
    typeof value.item.createdAt !== "string" ||
    typeof value.item.updatedAt !== "string"
  ) {
    throw new Error("Invalid lesson note response");
  }

  return {
    id: value.item.id,
    lessonId,
    contentMd: value.item.contentMd,
    timestampSeconds: value.item.timestampSeconds,
    createdAt: value.item.createdAt,
    updatedAt: value.item.updatedAt,
  };
}

function formatTimestamp(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return hours > 0
    ? [hours, minutes, remainingSeconds]
        .map((part) => String(part).padStart(2, "0"))
        .join(":")
    : [minutes, remainingSeconds]
        .map((part) => String(part).padStart(2, "0"))
        .join(":");
}

function previewMarkdown(contentMd: string): string {
  return contentMd
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/[`*_~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

function buildNotesUrl(
  playlistId: string,
  lessonId: string | null,
  scope: "lesson" | "playlist",
  query: string,
): string {
  const searchParams = new URLSearchParams({
    playlistId,
    limit: "50",
  });
  if (scope === "lesson" && lessonId) {
    searchParams.set("lessonId", lessonId);
  }
  if (query) {
    searchParams.set("q", query);
  }
  return `/api/notes?${searchParams.toString()}`;
}

export default function PlaylistNotesPanel({
  mode = "playlist",
  playlistId,
  lessonId,
  lessonTitle,
  lessonPosition,
  lessonNoteCount,
  lessonNotes = [],
  lessonNotesState = "loading",
  lessonNotesError = null,
  noteActionBusy = false,
  activeNoteId = null,
  playerError,
  pauseAndCaptureTimestamp,
  onSeekNote,
  onEditNote,
  onDeleteNote,
  onRetryLessonNotes,
  onNoteCreated,
}: Props) {
  const searchRef = useRef<HTMLInputElement>(null);
  const quickNoteRef = useRef<HTMLTextAreaElement>(null);
  const noteElements = useRef(new Map<string, HTMLLIElement>());
  const [scope, setScope] = useState<"lesson" | "playlist">("lesson");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [markerFilter, setMarkerFilter] = useState<"all" | "marked">("all");
  const [loadResult, setLoadResult] = useState<PlaylistNotesLoadResult | null>(
    null,
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [quickNoteOpen, setQuickNoteOpen] = useState(false);
  const [quickNoteContent, setQuickNoteContent] = useState("");
  const [quickTimestampInput, setQuickTimestampInput] = useState("");
  const [quickNoteGeneral, setQuickNoteGeneral] = useState(false);
  const [quickNoteBusy, setQuickNoteBusy] = useState(false);
  const [quickNoteError, setQuickNoteError] = useState<string | null>(null);

  const isLessonMode = mode === "lesson";
  const currentLessonScopeAvailable = lessonId !== null;
  const effectiveScope =
    isLessonMode || (scope === "lesson" && currentLessonScopeAvailable)
      ? "lesson"
      : "playlist";
  const requestUrl = !isLessonMode && playlistId
    ? buildNotesUrl(playlistId, lessonId, effectiveScope, debouncedSearch)
    : null;
  const requestKey =
    requestUrl === null ? null : `${requestUrl}|retry:${reloadKey}`;
  const currentLoadResult =
    loadResult?.requestKey === requestKey ? loadResult : null;
  const localLessonNotes: PlaylistNote[] = lessonNotes.map((note) => ({
    ...note,
    lessonId: lessonId ?? "",
    lessonTitle: lessonTitle ?? "",
    lessonPosition: lessonPosition ?? 0,
    deepLinkUrl:
      note.timestampSeconds !== null && note.timestampSeconds > 0
        ? `/lessons/${encodeURIComponent(lessonId ?? "")}?t=${note.timestampSeconds}`
        : `/lessons/${encodeURIComponent(lessonId ?? "")}`,
  }));
  const sourceNotes = isLessonMode
    ? localLessonNotes
    : currentLoadResult?.notes ?? [];
  const searchedNotes = sourceNotes.filter((note) => {
    if (!isLessonMode || !debouncedSearch) {
      return true;
    }
    const query = debouncedSearch.toLowerCase();
    return (
      note.contentMd.toLowerCase().includes(query) ||
      note.lessonTitle.toLowerCase().includes(query)
    );
  });
  const visibleNotes =
    markerFilter === "marked"
      ? searchedNotes.filter(
          (note) => extractTopicMarkers(note.contentMd).length > 0,
        )
      : searchedNotes;
  const visibleLoadState = isLessonMode
    ? lessonId === null
      ? "idle"
      : lessonNotesState
    : !playlistId
      ? "idle"
      : currentLoadResult?.state ?? "loading";
  const totalCount = isLessonMode
    ? visibleNotes.length
    : markerFilter === "marked"
      ? visibleNotes.length
      : currentLoadResult?.totalCount ?? 0;
  const loadError = isLessonMode
    ? lessonNotesError
    : currentLoadResult?.error ?? null;

  useEffect(() => {
    if (mode === "playlist") {
      searchRef.current?.focus();
    }
  }, [mode]);

  useEffect(() => {
    if (activeNoteId) {
      noteElements.current
        .get(activeNoteId)
        ?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }
  }, [activeNoteId]);

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );
    return () => window.clearTimeout(timeoutId);
  }, [search]);

  useEffect(() => {
    if (isLessonMode || !playlistId || requestUrl === null || requestKey === null) {
      return;
    }

    const requestedPlaylistId = playlistId;
    const requestedUrl = requestUrl;
    const requestedKey = requestKey;
    const controller = new AbortController();
    let active = true;

    async function loadNotes() {
      try {
        const response = await fetch(
          requestedUrl,
          { signal: controller.signal },
        );
        if (!response.ok) {
          throw new Error("Playlist notes request failed");
        }

        const result = parsePlaylistNotesResponse(
          await response.json(),
          requestedPlaylistId,
          effectiveScope,
        );
        if (!active) {
          return;
        }

        setLoadResult({
          requestKey: requestedKey,
          state: "ready",
          notes: result.items,
          totalCount: result.totalCount,
          error: null,
        });
      } catch {
        if (active && !controller.signal.aborted) {
          setLoadResult({
            requestKey: requestedKey,
            state: "error",
            notes: [],
            totalCount: 0,
            error: "Não foi possível carregar as notas desta aula.",
          });
        }
      }
    }

    void loadNotes();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    debouncedSearch,
    effectiveScope,
    lessonId,
    playlistId,
    reloadKey,
    isLessonMode,
    requestKey,
    requestUrl,
  ]);

  function beginQuickNote() {
    const timestamp =
      playerError === null ? pauseAndCaptureTimestamp() : null;
    setQuickNoteError(null);
    setQuickNoteContent("");
    setQuickTimestampInput(
      timestamp === null ? "" : formatTimestamp(timestamp),
    );
    setQuickNoteGeneral(false);
    setQuickNoteOpen(true);
    window.setTimeout(() => quickNoteRef.current?.focus(), 0);
  }

  async function saveQuickNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !lessonId ||
      lessonTitle === null ||
      lessonPosition === null ||
      quickNoteBusy
    ) {
      return;
    }

    const timestampSeconds = quickNoteGeneral
      ? null
      : parseTimestampInput(quickTimestampInput);
    if (timestampSeconds === null && !quickNoteGeneral) {
      setQuickNoteError("Informe um timestamp válido ou marque a nota como geral.");
      return;
    }
    if (quickNoteContent.trim().length === 0) {
      setQuickNoteError("Escreva o conteúdo da nota antes de salvar.");
      return;
    }

    setQuickNoteBusy(true);
    setQuickNoteError(null);
    try {
      const response = await fetch(
        `/api/lessons/${encodeURIComponent(lessonId)}/notes`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contentMd: quickNoteContent,
            timestampSeconds,
          }),
        },
      );
      if (!response.ok) {
        throw new Error("Quick note request failed");
      }

      const created = parseCreatedLessonNote(await response.json(), lessonId);
      onNoteCreated(created);
      const newNote: PlaylistNote = {
        ...created,
        lessonTitle,
        lessonPosition,
        deepLinkUrl:
          created.timestampSeconds !== null && created.timestampSeconds > 0
            ? `/lessons/${encodeURIComponent(lessonId)}?t=${created.timestampSeconds}`
            : `/lessons/${encodeURIComponent(lessonId)}`,
      };
      setLoadResult((current) => {
        if (current?.requestKey !== requestKey) {
          return current;
        }

        return {
          ...current,
          notes: current.notes.some((note) => note.id === newNote.id)
            ? current.notes.map((note) =>
                note.id === newNote.id ? newNote : note,
              )
            : [newNote, ...current.notes],
          totalCount: current.totalCount + 1,
        };
      });
      setQuickNoteContent("");
      setQuickTimestampInput("");
      setQuickNoteGeneral(false);
      quickNoteRef.current?.focus();
    } catch {
      setQuickNoteError("Não foi possível salvar a nota. Tente novamente.");
    } finally {
      setQuickNoteBusy(false);
    }
  }

  function seekCurrentLessonNote(note: PlaylistNote) {
    if (note.lessonId === lessonId && note.timestampSeconds !== null) {
      onSeekNote(note);
    }
  }

  return (
    <section
      className={styles.playlistNotesPanel}
      aria-label={isLessonMode ? "Minhas Notas da Aula" : "Painel de notas"}
      tabIndex={-1}
    >
      <div className={styles.playlistNotesHeader}>
        <div>
          <span className={styles.cardEyebrow}>
            {isLessonMode ? "AULA ATUAL" : "CADERNO DA TRILHA"}
          </span>
          <h2>{isLessonMode ? "Minhas Notas da Aula" : "Notas"}</h2>
        </div>
        <button
          className={styles.iconButton}
          type="button"
          aria-label="Atualizar notas"
          onClick={() => {
            if (isLessonMode) {
              onRetryLessonNotes?.();
            } else {
              setReloadKey((key) => key + 1);
            }
          }}
        >
          ↻
        </button>
      </div>

      <div className={styles.playlistNotesScope}>
        {!isLessonMode && (
          <div className={styles.playlistNotesTabs} role="group" aria-label="Escopo das notas">
            <button
              type="button"
              aria-pressed={effectiveScope === "lesson"}
              disabled={!currentLessonScopeAvailable}
              className={effectiveScope === "lesson" ? styles.playlistNotesTabActive : ""}
              onClick={() => setScope("lesson")}
            >
              Aula atual
            </button>
            <button
              type="button"
              aria-pressed={effectiveScope === "playlist"}
              className={effectiveScope === "playlist" ? styles.playlistNotesTabActive : ""}
              onClick={() => setScope("playlist")}
            >
              Trilha
            </button>
          </div>
        )}
        <span
          className={`${styles.playlistNotesLessonCount} ${styles.tabular}`}
          aria-label={`${lessonNoteCount} notas na aula atual`}
          title="Notas na aula atual"
        >
          {lessonNoteCount}
        </span>
      </div>

      <label className={styles.playlistNotesSearch}>
        <span aria-hidden="true">⌕</span>
        <input
          ref={searchRef}
          type="search"
          aria-label="Pesquisar notas"
          placeholder="Pesquisar notas…"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
      </label>

      <div className={styles.playlistNotesTabs} role="group" aria-label="Filtrar notas">
        <button
          type="button"
          aria-pressed={markerFilter === "all"}
          className={markerFilter === "all" ? styles.playlistNotesTabActive : ""}
          onClick={() => setMarkerFilter("all")}
        >
          Todas
        </button>
        <button
          type="button"
          aria-pressed={markerFilter === "marked"}
          className={markerFilter === "marked" ? styles.playlistNotesTabActive : ""}
          onClick={() => setMarkerFilter("marked")}
        >
          Marcadores (#/@)
        </button>
      </div>

      {lessonId && !isLessonMode && (
        <div className={styles.playlistNotesQuickCapture}>
          {!(visibleLoadState === "ready" && visibleNotes.length === 0) && (
            <button
              className={styles.noteSaveButton}
              type="button"
              onClick={beginQuickNote}
            >
              <span aria-hidden="true">＋</span> Capturar no tempo atual
            </button>
          )}
          {quickNoteOpen && (
            <form className={styles.playlistQuickNoteForm} onSubmit={saveQuickNote}>
              <label className={styles.noteField}>
                <span>Nova nota</span>
                <textarea
                  ref={quickNoteRef}
                  aria-label="Conteúdo da nota rápida"
                  rows={3}
                  value={quickNoteContent}
                  onChange={(event) =>
                    setQuickNoteContent(event.currentTarget.value)
                  }
                />
              </label>
              <label className={styles.noteTimestampField}>
                <span>Timestamp</span>
                <input
                  aria-label="Timestamp da nota rápida"
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  placeholder="[mm:ss] ou [hh:mm:ss]"
                  value={quickTimestampInput}
                  disabled={quickNoteGeneral}
                  onChange={(event) =>
                    setQuickTimestampInput(event.currentTarget.value)
                  }
                />
              </label>
              <label className={styles.noteGeneralToggle}>
                <input
                  type="checkbox"
                  checked={quickNoteGeneral}
                  onChange={(event) => {
                    setQuickNoteGeneral(event.currentTarget.checked);
                    if (event.currentTarget.checked) {
                      setQuickTimestampInput("");
                    }
                  }}
                />
                Nota geral
              </label>
              {quickNoteError && (
                <p className={styles.noteActionError} role="alert">
                  {quickNoteError}
                </p>
              )}
              <button
                className={styles.noteSaveButton}
                type="submit"
                disabled={quickNoteBusy}
              >
                {quickNoteBusy ? "Salvando…" : "Salvar nota"}
              </button>
            </form>
          )}
        </div>
      )}

      {visibleLoadState === "loading" && (
        <p className={styles.notesLoadState} role="status">
          Carregando notas…
        </p>
      )}
      {visibleLoadState === "error" && (
        <div className={styles.notesLoadError} role="alert">
          <span>{loadError}</span>
          <button
            className={styles.retryButton}
            type="button"
            onClick={() => {
              if (isLessonMode) {
                onRetryLessonNotes?.();
              } else {
                setReloadKey((key) => key + 1);
              }
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}
      {visibleLoadState === "ready" && visibleNotes.length === 0 && (
        <div className={styles.playlistNotesEmpty}>
          <strong>
            {markerFilter === "marked"
              ? "Nenhuma nota com marcadores encontrada."
              : effectiveScope === "lesson"
              ? "Nenhuma nota nesta aula ainda."
              : debouncedSearch
                ? "Nenhuma nota corresponde à pesquisa."
                : "Esta trilha ainda não tem notas."}
          </strong>
          <p>
            {isLessonMode || effectiveScope === "lesson"
              ? "Capture uma ideia no momento atual ou consulte as notas da trilha."
              : "As notas das aulas desta trilha aparecerão aqui."}
          </p>
          {!isLessonMode && effectiveScope === "lesson" ? (
            <button
              className={styles.textAction}
              type="button"
              onClick={beginQuickNote}
            >
              Capturar no tempo atual
            </button>
          ) : currentLessonScopeAvailable ? (
            <button
              className={styles.textAction}
              type="button"
              onClick={() => setScope("lesson")}
            >
              Ver notas da aula atual
            </button>
          ) : null}
        </div>
      )}
      {visibleLoadState === "ready" && visibleNotes.length > 0 && (
        <>
          <p className={styles.playlistNotesResultCount} role="status">
            {totalCount} {totalCount === 1 ? "nota" : "notas"}
            {effectiveScope === "lesson" ? " nesta aula" : " nesta trilha"}
          </p>
          <ul
            className={styles.playlistNotesList}
            aria-label={isLessonMode ? "Notas da aula" : "Notas salvas"}
          >
            {visibleNotes.map((note) => {
              const isCurrentLesson = note.lessonId === lessonId;
              return (
                <li
                  className={`${styles.playlistNoteCard} ${activeNoteId === note.id ? styles.playlistNoteCardActive : ""}`}
                  key={note.id}
                  ref={(element) => {
                    if (element) {
                      noteElements.current.set(note.id, element);
                    } else {
                      noteElements.current.delete(note.id);
                    }
                  }}
                  aria-current={activeNoteId === note.id ? "time" : undefined}
                >
                  {effectiveScope === "playlist" && (
                    <span className={styles.playlistNoteLesson}>
                      {note.lessonTitle}
                    </span>
                  )}
                  <div className={styles.playlistNoteCardHeader}>
                    {note.timestampSeconds === null ? (
                      <span className={styles.noteGeneralBadge}>Nota geral</span>
                    ) : isCurrentLesson ? (
                      <button
                        className={`${styles.noteTimestampBadge} ${styles.tabular}`}
                        type="button"
                        aria-label={`Ir para ${formatTimestamp(note.timestampSeconds)}`}
                        onClick={() => seekCurrentLessonNote(note)}
                      >
                        [{formatTimestamp(note.timestampSeconds)}]
                      </button>
                    ) : (
                      <span className={`${styles.noteTimestampBadge} ${styles.tabular}`}>
                        [{formatTimestamp(note.timestampSeconds)}]
                      </span>
                    )}
                    {isLessonMode && isCurrentLesson ? (
                      <div className={styles.playlistNoteActions}>
                        <button
                          className={styles.noteTextAction}
                          type="button"
                          aria-label="Editar nota"
                          disabled={noteActionBusy}
                          onClick={() => onEditNote?.(note.id)}
                        >
                          Editar
                        </button>
                        <button
                          className={styles.noteTextAction}
                          type="button"
                          aria-label="Excluir nota"
                          disabled={noteActionBusy}
                          onClick={() => onDeleteNote?.(note.id)}
                        >
                          Excluir
                        </button>
                      </div>
                    ) : !isCurrentLesson ? (
                      <PlaylistNoteOpenButton
                        lessonTitle={note.lessonTitle}
                        deepLinkUrl={note.deepLinkUrl}
                      />
                    ) : null}
                  </div>
                  <p className={styles.playlistNotePreview}>
                    {previewMarkdown(note.contentMd)}
                  </p>
                  <TopicMarkerLinks contentMarkdown={note.contentMd} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
