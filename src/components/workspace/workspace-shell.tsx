"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  parseDeepLinkTimestamp,
  parseTimestampInput,
  sortLessonNotes,
  type LessonTimestampNote,
} from "../../domain/notes/lesson-notes";
import { useYouTubePlayerSync } from "../use-youtube-player-sync";
import {
  CitationChip,
  ResourceDock,
  SourceBadge,
} from "./workspace-components";
import ImportPlaylistDialog, {
  type ImportedPlaylist,
} from "./import-playlist-dialog";
import styles from "./workspace-shell.module.css";

type WorkspacePlaylist = {
  id: string;
  youtubePlaylistId: string;
  title: string;
  channelTitle: string | null;
  lessonCount: number | null;
};

type PlaylistLesson = {
  id: string;
  youtubeVideoId: string;
  title: string;
  position: number;
  durationSeconds: number;
  status: "available";
};

type LessonPlaylist = Omit<WorkspacePlaylist, "lessonCount">;
type LoadState = "idle" | "loading" | "ready" | "error";

type WorkspaceLessonNote = LessonTimestampNote & {
  lessonId: string;
  contentMd: string;
  createdAt: string;
  updatedAt: string;
};

type NoteEditorState = {
  noteId: string | null;
  contentMd: string;
  timestampInput: string;
  isGeneral: boolean;
};

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super(`Request failed with status ${status}`);
  }
}

const railItems = [
  { icon: "▣", label: "Playlists", active: true },
  { icon: "✎", label: "Notas" },
  { icon: "◇", label: "Fórmulas" },
  { icon: "▤", label: "Acervo" },
  { icon: "✧", label: "Insights" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parsePlaylists(value: unknown): WorkspacePlaylist[] {
  if (!isRecord(value) || !Array.isArray(value.playlists)) {
    throw new Error("Invalid playlist response");
  }

  return value.playlists.map((item: unknown) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.youtubePlaylistId !== "string" ||
      typeof item.title !== "string" ||
      (typeof item.channelTitle !== "string" && item.channelTitle !== null) ||
      !isNonNegativeInteger(item.lessonCount)
    ) {
      throw new Error("Invalid playlist response");
    }

    return {
      id: item.id,
      youtubePlaylistId: item.youtubePlaylistId,
      title: item.title,
      channelTitle: item.channelTitle,
      lessonCount: item.lessonCount,
    };
  });
}

function parseLessonPlaylist(value: unknown): LessonPlaylist {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.youtubePlaylistId !== "string" ||
    typeof value.title !== "string" ||
    (typeof value.channelTitle !== "string" && value.channelTitle !== null)
  ) {
    throw new Error("Invalid playlist details response");
  }

  return {
    id: value.id,
    youtubePlaylistId: value.youtubePlaylistId,
    title: value.title,
    channelTitle: value.channelTitle,
  };
}

function parseLessons(value: unknown): {
  playlist: LessonPlaylist;
  lessons: PlaylistLesson[];
} {
  if (!isRecord(value) || !Array.isArray(value.lessons)) {
    throw new Error("Invalid lessons response");
  }

  const playlist = parseLessonPlaylist(value.playlist);
  const lessons: PlaylistLesson[] = value.lessons.map((item: unknown) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.youtubeVideoId !== "string" ||
      typeof item.title !== "string" ||
      !isNonNegativeInteger(item.position) ||
      !isNonNegativeInteger(item.durationSeconds) ||
      item.status !== "available"
    ) {
      throw new Error("Invalid lessons response");
    }

    return {
      id: item.id,
      youtubeVideoId: item.youtubeVideoId,
      title: item.title,
      position: item.position,
      durationSeconds: item.durationSeconds,
      status: "available",
    };
  });

  return { playlist, lessons };
}

function parseLessonNote(value: unknown): WorkspaceLessonNote {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.lessonId !== "string" ||
    typeof value.contentMd !== "string" ||
    (value.timestampSeconds !== null &&
      !isNonNegativeInteger(value.timestampSeconds)) ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string"
  ) {
    throw new Error("Invalid lesson note response");
  }

  return {
    id: value.id,
    lessonId: value.lessonId,
    contentMd: value.contentMd,
    timestampSeconds: value.timestampSeconds,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function parseLessonNotes(value: unknown): WorkspaceLessonNote[] {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new Error("Invalid lesson notes response");
  }
  return value.items.map(parseLessonNote);
}

function parseLessonNoteItem(value: unknown): WorkspaceLessonNote {
  if (!isRecord(value) || !("item" in value)) {
    throw new Error("Invalid lesson note response");
  }
  return parseLessonNote(value.item);
}

function formatDuration(durationSeconds: number): string {
  const hours = Math.floor(durationSeconds / 3600);
  const minutes = Math.floor((durationSeconds % 3600) / 60);
  const seconds = durationSeconds % 60;

  if (hours > 0) {
    return [hours, minutes, seconds]
      .map((part) => String(part).padStart(2, "0"))
      .join(":");
  }

  return [minutes, seconds]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function formatPosition(position: number): string {
  return String(position + 1).padStart(2, "0");
}

function getLessonsErrorMessage(error: unknown): string {
  if (error instanceof HttpStatusError) {
    if (error.status === 400) {
      return "O identificador desta playlist é inválido.";
    }
    if (error.status === 404) {
      return "Esta playlist não foi encontrada. Atualize a lista e tente novamente.";
    }
  }

  return "Não foi possível carregar as aulas desta playlist. Tente novamente.";
}

function getNotesErrorMessage(): string {
  return "Não foi possível carregar as notas desta aula.";
}

function getNoteActionErrorMessage(error: unknown): string {
  if (error instanceof HttpStatusError && error.status === 404) {
    return "Esta nota não foi encontrada. Atualize a lista e tente novamente.";
  }
  if (error instanceof HttpStatusError && error.status === 400) {
    return "Revise o conteúdo e o timestamp da nota.";
  }
  return "Não foi possível salvar a alteração. Tente novamente.";
}

function getNoteTimestampInput(timestampSeconds: number | null): string {
  return timestampSeconds === null ? "" : formatDuration(timestampSeconds);
}

export default function WorkspaceShell() {
  const [railCollapsed, setRailCollapsed] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [playlists, setPlaylists] = useState<WorkspacePlaylist[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    null,
  );
  const [lessons, setLessons] = useState<PlaylistLesson[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const selectedLessonIdRef = useRef<string | null>(null);
  const [playlistsState, setPlaylistsState] = useState<LoadState>("loading");
  const [lessonsState, setLessonsState] = useState<LoadState>("idle");
  const [lessonsError, setLessonsError] = useState<string | null>(null);
  const [notes, setNotes] = useState<WorkspaceLessonNote[]>([]);
  const [notesLessonId, setNotesLessonId] = useState<string | null>(null);
  const [notesState, setNotesState] = useState<LoadState>("idle");
  const [notesError, setNotesError] = useState<string | null>(null);
  const [noteActionError, setNoteActionError] = useState<string | null>(null);
  const [noteEditor, setNoteEditor] = useState<NoteEditorState | null>(null);
  const [noteActionBusy, setNoteActionBusy] = useState(false);
  const [notesReloadKey, setNotesReloadKey] = useState(0);
  const [clickedNoteId, setClickedNoteId] = useState<string | null>(null);
  const [playlistsReloadKey, setPlaylistsReloadKey] = useState(0);
  const [lessonsReloadKey, setLessonsReloadKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [initialSeekSeconds] = useState<number | null>(() =>
    typeof window === "undefined"
      ? null
      : parseDeepLinkTimestamp(new URLSearchParams(window.location.search)),
  );
  const noteElements = useRef(new Map<string, HTMLLIElement>());
  const notesRequestRevision = useRef(0);

  const selectedPlaylist =
    playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null;
  const selectedLesson =
    lessons.find((lesson) => lesson.id === selectedLessonId) ?? null;
  const visibleNotes =
    notesLessonId === selectedLessonId ? notes : [];
  const visibleNotesState: LoadState = !selectedLessonId
    ? "idle"
    : notesLessonId === selectedLessonId
      ? notesState
      : "loading";
  const visibleNotesError =
    notesLessonId === selectedLessonId ? notesError : null;
  const {
    containerRef: playerContainerRef,
    isPlaying,
    activeNoteId,
    playerError,
    pauseAndCaptureTimestamp,
    seekTo,
  } = useYouTubePlayerSync({
    videoId: selectedLesson?.youtubeVideoId ?? null,
    notes: visibleNotes,
    durationSeconds: selectedLesson?.durationSeconds,
    initialSeekSeconds,
  });
  const highlightedNoteId =
    activeNoteId ?? (isPlaying ? null : clickedNoteId);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadPlaylists() {
      setPlaylistsState("loading");

      try {
        const response = await fetch("/api/playlists", {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new HttpStatusError(response.status);
        }

        const result = parsePlaylists(await response.json());
        if (!active) {
          return;
        }

        setPlaylists(result);
        setPlaylistsState("ready");
        setSelectedPlaylistId((current) => {
          if (current && result.some((playlist) => playlist.id === current)) {
            return current;
          }
          return result[0]?.id ?? null;
        });
      } catch {
        if (active && !controller.signal.aborted) {
          setPlaylistsState("error");
        }
      }
    }

    void loadPlaylists();
    return () => {
      active = false;
      controller.abort();
    };
  }, [playlistsReloadKey]);

  useEffect(() => {
    if (!selectedPlaylistId) {
      return;
    }
    const playlistId: string = selectedPlaylistId;

    const controller = new AbortController();
    let active = true;

    async function loadLessons() {
      setLessons([]);
      selectedLessonIdRef.current = null;
      setSelectedLessonId(null);
      setLessonsState("loading");
      setLessonsError(null);

      try {
        const response = await fetch(
          `/api/playlists/${encodeURIComponent(playlistId)}/lessons`,
          { signal: controller.signal },
        );
        if (!response.ok) {
          throw new HttpStatusError(response.status);
        }

        const result = parseLessons(await response.json());
        if (!active || result.playlist.id !== playlistId) {
          return;
        }

        setPlaylists((current) =>
          current.map((playlist) =>
            playlist.id === result.playlist.id
              ? {
                  ...playlist,
                  ...result.playlist,
                  lessonCount: result.lessons.length,
                }
              : playlist,
          ),
        );
        setLessons(result.lessons);
        setLessonsState("ready");
      } catch (error) {
        if (active && !controller.signal.aborted) {
          setLessonsError(getLessonsErrorMessage(error));
          setLessonsState("error");
        }
      }
    }

    void loadLessons();
    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedPlaylistId, lessonsReloadKey]);

  useEffect(() => {
    if (!selectedLessonId) {
      return;
    }

    const lessonId = selectedLessonId;
    const controller = new AbortController();
    const requestRevision = ++notesRequestRevision.current;
    let active = true;

    async function loadNotes() {
      setNotes([]);
      setNotesState("loading");
      setNotesError(null);
      setNoteActionError(null);
      setNoteEditor(null);

      try {
        const response = await fetch(
          `/api/lessons/${encodeURIComponent(lessonId)}/notes`,
          { signal: controller.signal },
        );
        if (!response.ok) {
          throw new HttpStatusError(response.status);
        }

        const result = parseLessonNotes(await response.json());
        if (
          !active ||
          requestRevision !== notesRequestRevision.current ||
          result.some((note) => note.lessonId !== lessonId)
        ) {
          return;
        }

        setNotes(sortLessonNotes(result));
        setNotesLessonId(lessonId);
        setNotesState("ready");
      } catch {
        if (
          active &&
          !controller.signal.aborted &&
          requestRevision === notesRequestRevision.current
        ) {
          setNotesError(getNotesErrorMessage());
          setNotesLessonId(lessonId);
          setNotesState("error");
        }
      }
    }

    void loadNotes();
    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedLessonId, notesReloadKey]);

  useEffect(() => {
    if (!highlightedNoteId) {
      return;
    }
    noteElements.current
      .get(highlightedNoteId)
      ?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [highlightedNoteId]);

  function beginNewNote() {
    const timestamp =
      playerError === null
        ? pauseAndCaptureTimestamp()
        : null;
    setNoteActionError(null);
    setNoteEditor({
      noteId: null,
      contentMd: "",
      timestampInput:
        timestamp === null ? "" : getNoteTimestampInput(timestamp),
      isGeneral: false,
    });
  }

  function beginEditNote(note: WorkspaceLessonNote) {
    setNoteActionError(null);
    setNoteEditor({
      noteId: note.id,
      contentMd: note.contentMd,
      timestampInput: getNoteTimestampInput(note.timestampSeconds),
      isGeneral: note.timestampSeconds === null,
    });
  }

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!noteEditor || !selectedLessonId || noteActionBusy) {
      return;
    }

    const timestampSeconds = noteEditor.isGeneral
      ? null
      : parseTimestampInput(noteEditor.timestampInput);
    if (timestampSeconds === null && !noteEditor.isGeneral) {
      setNoteActionError(
        "Informe um timestamp válido ou marque a nota como geral.",
      );
      return;
    }
    if (noteEditor.contentMd.trim().length === 0) {
      setNoteActionError("Escreva o conteúdo da nota antes de salvar.");
      return;
    }

    setNoteActionBusy(true);
    setNoteActionError(null);
    try {
      const noteId = noteEditor.noteId;
      const isEditing = noteId !== null;
      const response = await fetch(
        isEditing
          ? `/api/notes/${encodeURIComponent(noteId)}`
          : `/api/lessons/${encodeURIComponent(selectedLessonId)}/notes`,
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contentMd: noteEditor.contentMd,
            timestampSeconds,
          }),
        },
      );
      if (!response.ok) {
        throw new HttpStatusError(response.status);
      }

      const item = parseLessonNoteItem(await response.json());
      if (item.lessonId !== selectedLessonId) {
        throw new Error("Invalid lesson note response");
      }
      if (selectedLessonIdRef.current !== selectedLessonId) {
        return;
      }
      notesRequestRevision.current += 1;
      setNotes((current) =>
        sortLessonNotes([
          ...current.filter((note) => note.id !== item.id),
          item,
        ]),
      );
      setNotesLessonId(selectedLessonId);
      setNotesState("ready");
      setNotesError(null);
      setNoteEditor(null);
    } catch (error) {
      setNoteActionError(getNoteActionErrorMessage(error));
    } finally {
      setNoteActionBusy(false);
    }
  }

  async function deleteNote(noteId: string) {
    if (noteActionBusy) {
      return;
    }

    setNoteActionBusy(true);
    setNoteActionError(null);
    try {
      const response = await fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new HttpStatusError(response.status);
      }

      if (selectedLessonIdRef.current !== selectedLessonId) {
        return;
      }
      notesRequestRevision.current += 1;
      setNotes((current) => current.filter((note) => note.id !== noteId));
      setNotesLessonId(selectedLessonId);
      setNotesState("ready");
      setNotesError(null);
      setClickedNoteId((current) => (current === noteId ? null : current));
      if (noteEditor?.noteId === noteId) {
        setNoteEditor(null);
      }
    } catch (error) {
      setNoteActionError(getNoteActionErrorMessage(error));
    } finally {
      setNoteActionBusy(false);
    }
  }

  function seekToNote(note: WorkspaceLessonNote) {
    if (note.timestampSeconds === null) {
      return;
    }
    setClickedNoteId(note.id);
    seekTo(note.timestampSeconds);
  }

  function showPlannedSpec(spec: string) {
    setNotice(`${spec} será disponibilizada em uma próxima etapa.`);
  }

  function selectPlaylist(playlist: WorkspacePlaylist) {
    if (playlist.id === selectedPlaylistId) {
      setLessonsReloadKey((key) => key + 1);
      return;
    }

    setSelectedPlaylistId(playlist.id);
    selectedLessonIdRef.current = null;
    setSelectedLessonId(null);
    setNoteEditor(null);
  }

  function handlePlaylistImported(playlist: ImportedPlaylist) {
    setPlaylists((current) => [
      {
        id: playlist.id,
        youtubePlaylistId: playlist.youtubePlaylistId,
        title: playlist.title,
        channelTitle: playlist.channelTitle,
        lessonCount: playlist.totalLessons,
      },
      ...current.filter((item) => item.id !== playlist.id),
    ]);
    setSelectedPlaylistId(playlist.id);
    selectedLessonIdRef.current = null;
    setSelectedLessonId(null);
    setNoteEditor(null);
    setImportDialogOpen(false);
    setNotice(
      `${playlist.title} foi importada com ${playlist.totalLessons} aulas.`,
    );
    setPlaylistsReloadKey((key) => key + 1);
    setLessonsReloadKey((key) => key + 1);
  }

  function handleOpenExistingPlaylist(playlistId: string) {
    const existing = playlists.find((playlist) => playlist.id === playlistId);
    if (!existing) {
      setPlaylists((current) => [
        {
          id: playlistId,
          youtubePlaylistId: "",
          title: "Playlist existente",
          channelTitle: null,
          lessonCount: null,
        },
        ...current,
      ]);
    }

    setSelectedPlaylistId(playlistId);
    selectedLessonIdRef.current = null;
    setSelectedLessonId(null);
    setNoteEditor(null);
    setImportDialogOpen(false);
    setNotice("Playlist existente selecionada.");
    setPlaylistsReloadKey((key) => key + 1);
    setLessonsReloadKey((key) => key + 1);
  }

  return (
    <main className={styles.appShell}>
      <header className={styles.topbar}>
        <Link className={styles.brand} href="/" aria-label="Study Tracker — início">
          <span className={styles.brandMark}>AT</span>
          <span className={styles.brandText}>
            <strong>Aprendendo</strong>
            <small>TECHNOLOGY WORKSPACE</small>
          </span>
        </Link>

        <label className={styles.globalSearch}>
          <span aria-hidden="true">⌕</span>
          <input aria-label="Busca global" placeholder="Buscar aulas, notas e fontes..." />
          <kbd>⌘ K</kbd>
        </label>

        <div className={styles.topbarActions}>
          <div className={styles.syncStatus}>
            <span className={styles.syncDot} />
            <span>Sincronizado</span>
          </div>
          <button
            className={styles.importButton}
            type="button"
            aria-haspopup="dialog"
            onClick={() => setImportDialogOpen(true)}
          >
            <span aria-hidden="true">＋</span>
            Importar playlist
          </button>
          <button className={styles.avatar} type="button" aria-label="Conta de estudante">
            SM
          </button>
        </div>
      </header>

      {notice && (
        <div className={styles.notice} role="status" aria-live="polite">
          {notice}
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      )}

      {importDialogOpen && (
        <ImportPlaylistDialog
          open={importDialogOpen}
          onClose={() => setImportDialogOpen(false)}
          onImported={handlePlaylistImported}
          onOpenExisting={handleOpenExistingPlaylist}
        />
      )}

      <div className={`${styles.workspaceGrid} ${railCollapsed ? styles.railCollapsed : ""} ${dockOpen ? "" : styles.dockCollapsed}`}>
        <nav className={styles.rail} aria-label="Navegação principal">
          <div className={styles.railItems}>
            {railItems.map((item) => (
              <button
                key={item.label}
                className={`${styles.railItem} ${item.active ? styles.railItemActive : ""}`}
                type="button"
                aria-label={item.label}
                aria-current={item.active ? "page" : undefined}
                title={railCollapsed ? item.label : undefined}
              >
                <span className={styles.railIcon} aria-hidden="true">{item.icon}</span>
                {!railCollapsed && <span>{item.label}</span>}
              </button>
            ))}
          </div>
          <button
            className={styles.railToggle}
            type="button"
            aria-label={railCollapsed ? "Expandir navegação" : "Recolher navegação"}
            aria-expanded={!railCollapsed}
            onClick={() => setRailCollapsed((collapsed) => !collapsed)}
          >
            <span aria-hidden="true">{railCollapsed ? "»" : "«"}</span>
            {!railCollapsed && <span>Recolher</span>}
          </button>
        </nav>

        <aside className={styles.secondaryColumn} aria-label="Playlist e aulas">
          <div className={styles.secondaryHeader}>
            <div>
              <span className={styles.cardEyebrow}>SEU WORKSPACE</span>
              <h1>Playlists</h1>
            </div>
            <button
              className={styles.iconButton}
              type="button"
              aria-label="Adicionar playlist"
              onClick={() => setImportDialogOpen(true)}
            >
              +
            </button>
          </div>

          <div className={styles.playlistCollection} aria-label="Playlists">
            {playlistsState === "loading" && (
              <p className={styles.loadMessage} role="status">
                Carregando playlists…
              </p>
            )}
            {playlistsState === "error" && (
              <div className={styles.loadError} role="status">
                <span>Não foi possível carregar as playlists.</span>
                <button
                  className={styles.retryButton}
                  type="button"
                  aria-label="Recarregar playlists"
                  onClick={() => setPlaylistsReloadKey((key) => key + 1)}
                >
                  Tentar novamente
                </button>
              </div>
            )}
            {playlistsState === "ready" && playlists.length === 0 && (
              <div className={styles.listEmptyState}>
                <strong>Nenhuma playlist no workspace</strong>
                <p>Importe uma playlist pública para começar a estudar.</p>
                <button
                  className={styles.specCta}
                  type="button"
                  aria-label="Importar sua primeira playlist"
                  onClick={() => setImportDialogOpen(true)}
                >
                  Importar playlist
                </button>
              </div>
            )}
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                className={`${styles.playlistSelect} ${selectedPlaylistId === playlist.id ? styles.playlistSelectActive : ""}`}
                type="button"
                aria-pressed={selectedPlaylistId === playlist.id}
                onClick={() => selectPlaylist(playlist)}
              >
                <span className={styles.playlistArtwork} aria-hidden="true">YT</span>
                <span className={styles.playlistSummary}>
                  <strong>{playlist.title}</strong>
                  <small>{playlist.channelTitle?.trim() || "Canal não informado"}</small>
                </span>
                <span className={`${styles.playlistLessonCount} ${styles.tabular}`}>
                  {playlist.lessonCount ?? "—"}
                </span>
              </button>
            ))}
          </div>

          {selectedPlaylist && (
            <>
              <div className={styles.lessonSectionHeader}>
                <span>AULAS</span>
                <span className={`${styles.lessonCount} ${styles.tabular}`}>
                  {selectedPlaylist.lessonCount ?? "—"}
                </span>
              </div>

              {lessonsState === "loading" && (
                <p className={styles.loadMessage} role="status">
                  Carregando aulas…
                </p>
              )}
              {lessonsState === "error" && (
                <>
                  <div className={styles.loadError} role="alert">
                    <span>{lessonsError}</span>
                    <button
                      className={styles.retryButton}
                      type="button"
                      onClick={() => setLessonsReloadKey((key) => key + 1)}
                    >
                      Tentar novamente
                    </button>
                  </div>
                  {selectedPlaylist.lessonCount !== null && (
                    <div className={styles.importedLessonsSummary} role="status">
                      <span className={styles.importedLessonsIcon} aria-hidden="true">!</span>
                      <strong>{selectedPlaylist.lessonCount} aulas importadas</strong>
                      <small>Os títulos não puderam ser carregados. Tente novamente.</small>
                    </div>
                  )}
                </>
              )}
              {lessonsState === "ready" && lessons.length === 0 && (
                <p className={styles.loadMessage}>
                  Esta playlist ainda não tem aulas disponíveis.
                </p>
              )}
              {lessonsState === "ready" && lessons.length > 0 && (
                <div className={styles.lessonList}>
                  {lessons.map((lesson) => (
                    <button
                      key={lesson.id}
                      className={`${styles.lessonItem} ${selectedLessonId === lesson.id ? styles.lessonItemActive : ""}`}
                      type="button"
                      aria-label={`${formatPosition(lesson.position)} ${lesson.title} ${formatDuration(lesson.durationSeconds)}`}
                      aria-pressed={selectedLessonId === lesson.id}
                      onClick={() => {
                        selectedLessonIdRef.current = lesson.id;
                        setSelectedLessonId(lesson.id);
                        setClickedNoteId(null);
                        setNoteEditor(null);
                        setNoteActionError(null);
                      }}
                    >
                      <span className={`${styles.lessonNumber} ${styles.tabular}`}>
                        {formatPosition(lesson.position)}
                      </span>
                      <span className={styles.lessonInfo}>
                        <strong>{lesson.title}</strong>
                        <small className={styles.tabular}>
                          {formatDuration(lesson.durationSeconds)}
                        </small>
                      </span>
                      {selectedLessonId === lesson.id && (
                        <span className={styles.nowPlaying} aria-label="Aula selecionada" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </aside>

        <section className={styles.canvas} aria-label="Área de estudo">
          {selectedPlaylist ? (
            <>
              <div className={styles.canvasTopline}>
                <div className={styles.breadcrumbs}>
                  <span>{selectedPlaylist.title}</span>
                  <span aria-hidden="true">/</span>
                  <strong>
                    {selectedLesson
                      ? `Aula ${formatPosition(selectedLesson.position)}`
                      : "Playlist"}
                  </strong>
                </div>
                <button className={styles.canvasMenu} type="button" aria-label="Mais opções da aula">
                  ···
                </button>
              </div>

              <div className={styles.canvasHeading}>
                <div>
                  <p className={styles.lessonOverline}>
                    {selectedLesson ? "AULA DA PLAYLIST" : "PLAYLIST IMPORTADA"}
                  </p>
                  <h2>{selectedLesson?.title ?? selectedPlaylist.title}</h2>
                  <p className={styles.lessonByline}>
                    {selectedLesson
                      ? `${selectedPlaylist.channelTitle?.trim() || "Canal não informado"} · ${formatDuration(selectedLesson.durationSeconds)}`
                      : `${selectedPlaylist.lessonCount ?? "—"} aulas na playlist selecionada`}
                  </p>
                </div>
                {lessonsState !== "error" && (
                  <SourceBadge
                    status="submitted"
                    scope={selectedLesson ? "Aula" : "Playlist"}
                  />
                )}
              </div>

              {selectedLesson ? (
                <>
                  <div className={styles.lessonVideoFrame}>
                    <div
                      ref={playerContainerRef}
                      title={`Player do YouTube: ${selectedLesson.title}`}
                    />
                  </div>
                  <a
                    className={styles.lessonVideoLink}
                    href={`https://www.youtube.com/watch?v=${encodeURIComponent(selectedLesson.youtubeVideoId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Abrir no YouTube
                  </a>
                  {playerError && (
                    <p className={styles.playerFallback} role="status">
                      {playerError === "embed_blocked"
                        ? "O YouTube bloqueou o player incorporado."
                        : "Não foi possível carregar o player."}{" "}
                      Use o link externo e informe timestamps manualmente.
                    </p>
                  )}
                </>
              ) : lessonsState === "loading" ? (
                <div className={styles.canvasLoadState} role="status">
                  Carregando as aulas desta playlist…
                </div>
              ) : lessonsState === "error" ? (
                <div className={styles.canvasLoadState}>
                  Não foi possível carregar as aulas. Tente novamente na lista.
                </div>
              ) : lessons.length === 0 ? (
                <div className={styles.canvasLoadState}>
                  Esta playlist ainda não tem aulas disponíveis.
                </div>
              ) : (
                <div className={styles.canvasLoadState}>
                  Selecione uma aula na coluna à esquerda para começar.
                </div>
              )}

              <div className={styles.canvasSectionHeader}>
                <div>
                  <span className={styles.sectionIcon} aria-hidden="true">✎</span>
                  <h3>{selectedLesson ? "Notas desta aula" : "Anotações e timestamps"}</h3>
                  <span className={`${styles.noteCount} ${styles.tabular}`}>
                    {selectedLesson ? visibleNotes.length : 0}
                  </span>
                </div>
                {selectedLesson && (
                  <button
                    className={styles.smallAction}
                    type="button"
                    onClick={beginNewNote}
                  >
                    <span aria-hidden="true">＋</span> Adicionar nota
                  </button>
                )}
              </div>

              {noteEditor && selectedLesson && (
                <form className={styles.noteEditor} onSubmit={saveNote}>
                  <label className={styles.noteField}>
                    <span>Conteúdo da nota</span>
                    <textarea
                      aria-label="Conteúdo da nota"
                      value={noteEditor.contentMd}
                      onChange={(event) =>
                        setNoteEditor((current) =>
                          current
                            ? { ...current, contentMd: event.target.value }
                            : current,
                        )
                      }
                      rows={4}
                    />
                  </label>
                  <label className={styles.noteTimestampField}>
                    <span>Timestamp</span>
                    <input
                      aria-label="Timestamp da nota"
                      type="text"
                      inputMode="text"
                      autoComplete="off"
                      placeholder="[mm:ss] ou [hh:mm:ss]"
                      value={noteEditor.timestampInput}
                      disabled={noteEditor.isGeneral}
                      onChange={(event) =>
                        setNoteEditor((current) =>
                          current
                            ? { ...current, timestampInput: event.target.value }
                            : current,
                        )
                      }
                    />
                  </label>
                  <label className={styles.noteGeneralToggle}>
                    <input
                      type="checkbox"
                      checked={noteEditor.isGeneral}
                      onChange={(event) =>
                        setNoteEditor((current) =>
                          current
                            ? {
                                ...current,
                                isGeneral: event.target.checked,
                                timestampInput: event.target.checked
                                  ? ""
                                  : current.timestampInput,
                              }
                            : current,
                        )
                      }
                    />
                    Nota geral
                  </label>
                  <div className={styles.noteEditorActions}>
                    <button
                      className={styles.noteCancelButton}
                      type="button"
                      onClick={() => setNoteEditor(null)}
                      disabled={noteActionBusy}
                    >
                      Cancelar
                    </button>
                    <button
                      className={styles.noteSaveButton}
                      type="submit"
                      disabled={noteActionBusy}
                    >
                      {noteActionBusy
                        ? "Salvando…"
                        : noteEditor.noteId
                          ? "Salvar alterações"
                          : "Salvar nota"}
                    </button>
                  </div>
                </form>
              )}

              {noteActionError && (
                <p className={styles.noteActionError} role="alert">
                  {noteActionError}
                </p>
              )}

              {selectedLesson && visibleNotesState === "loading" && (
                <div className={styles.notesLoadState} role="status">
                  Carregando notas da aula…
                </div>
              )}
              {selectedLesson && visibleNotesState === "error" && (
                <div className={styles.notesLoadError} role="alert">
                  <span>{visibleNotesError}</span>
                  <button
                    className={styles.retryButton}
                    type="button"
                    onClick={() => setNotesReloadKey((key) => key + 1)}
                  >
                    Tentar novamente
                  </button>
                </div>
              )}
              {selectedLesson && visibleNotesState === "ready" && visibleNotes.length === 0 && (
                <div className={styles.notesEmpty}>
                  <strong>Nenhuma nota nesta aula ainda.</strong>
                  <p>Adicione uma nota geral ou ancore uma ideia em um timestamp.</p>
                </div>
              )}
              {selectedLesson && visibleNotesState === "ready" && visibleNotes.length > 0 && (
                <ul className={styles.noteList} aria-label="Notas da aula">
                  {visibleNotes.map((note) => (
                    <li
                      key={note.id}
                      ref={(element) => {
                        if (element) {
                          noteElements.current.set(note.id, element);
                        } else {
                          noteElements.current.delete(note.id);
                        }
                      }}
                      className={`${styles.noteItem} ${highlightedNoteId === note.id ? styles.noteItemActive : ""}`}
                      aria-current={
                        highlightedNoteId === note.id ? "time" : undefined
                      }
                    >
                      <div className={styles.noteItemHeader}>
                        {note.timestampSeconds === null ? (
                          <span className={styles.noteGeneralBadge}>
                            Nota geral
                          </span>
                        ) : (
                          <button
                            className={`${styles.noteTimestampBadge} ${styles.tabular}`}
                            type="button"
                            aria-label={`Ir para ${formatDuration(note.timestampSeconds)}`}
                            onClick={() => seekToNote(note)}
                          >
                            [{formatDuration(note.timestampSeconds)}]
                          </button>
                        )}
                        <div className={styles.noteItemActions}>
                          <button
                            className={styles.noteTextAction}
                            type="button"
                            aria-label="Editar nota"
                            onClick={() => beginEditNote(note)}
                          >
                            Editar
                          </button>
                          <button
                            className={styles.noteTextAction}
                            type="button"
                            aria-label="Excluir nota"
                            disabled={noteActionBusy}
                            onClick={() => void deleteNote(note.id)}
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                      <p className={styles.noteContent}>{note.contentMd}</p>
                    </li>
                  ))}
                </ul>
              )}

              <div className={styles.canvasFooter}>
                <span><span className={styles.footerDot} /> Salvamento automático ativo</span>
                <span className={styles.tabular}>Última atividade agora</span>
              </div>
            </>
          ) : (
            <div className={styles.workspaceEmptyState}>
              <div className={styles.importedPlaylistArtwork} aria-hidden="true">▤</div>
              {playlistsState === "loading" ? (
                <>
                  <span className={styles.cardEyebrow}>SEU WORKSPACE</span>
                  <h2>Buscando suas playlists…</h2>
                  <p>Estamos buscando suas playlists e aulas.</p>
                </>
              ) : playlistsState === "error" ? (
                <>
                  <span className={styles.cardEyebrow}>SEU WORKSPACE</span>
                  <h2>Não foi possível carregar as playlists</h2>
                  <p>Tente novamente. Nenhum detalhe técnico foi exibido.</p>
                  <button
                    className={styles.retryButton}
                    type="button"
                    onClick={() => setPlaylistsReloadKey((key) => key + 1)}
                  >
                    Tentar novamente
                  </button>
                </>
              ) : (
                <>
                  <span className={styles.cardEyebrow}>COMECE A ESTUDAR</span>
                  <h2>Seu workspace está vazio</h2>
                  <p>Importe uma playlist pública do YouTube para organizar suas aulas.</p>
                  <button
                    className={styles.emptyImportButton}
                    type="button"
                    aria-label="Importar uma playlist"
                    onClick={() => setImportDialogOpen(true)}
                  >
                    Importar sua primeira playlist
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        {dockOpen ? (
          <aside className={styles.dock} aria-label="Dock contextual">
            <div className={styles.dockTopActions}>
              <span className={styles.dockContextLabel}>CONTEXTO DA AULA</span>
              <button
                className={styles.iconButton}
                type="button"
                aria-label="Recolher dock contextual"
                onClick={() => setDockOpen(false)}
              >
                »
              </button>
            </div>
            <ResourceDock onOpenSpec={showPlannedSpec} />
            <div className={styles.citationFootnote}>
              <CitationChip state="empty" onOpenSpec={showPlannedSpec} />
            </div>
          </aside>
        ) : (
          <button
            className={styles.openDockButton}
            type="button"
            aria-label="Expandir dock contextual"
            onClick={() => setDockOpen(true)}
          >
            <span aria-hidden="true">‹</span>
            Recursos
          </button>
        )}
      </div>
    </main>
  );
}