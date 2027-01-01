"use client";

import Link from "next/link";
import Image from "next/image";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { LessonProgressStatus } from "../../domain/lessons/lesson-progress";
import { normalizeTopicSlug } from "../../domain/topics/topic-markers";
import {
  parseDeepLinkTimestamp,
  parseTimestampInput,
  sortLessonNotes,
  type LessonTimestampNote,
} from "../../domain/notes/lesson-notes";
import type { SummaryMindMapInput } from "../../domain/exports/summary-mindmap";
import type {
  TodayQueueItem,
  WeeklyGoalProgress,
  WeeklyStudyGoal,
} from "../../domain/today/today-queue";
import { useYouTubePlayerSync } from "../use-youtube-player-sync";
import {
  CitationChip,
  ResourceDock,
  SourceBadge,
} from "./workspace-components";
import PlaylistNotesPanel from "./playlist-notes-panel";
import TopicMarkerLinks from "./topic-marker-links";
import SummaryExportMenu from "./summary-export-menu";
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

type LessonProgressDto = {
  lessonId: string;
  status: LessonProgressStatus;
  lastPositionSeconds: number;
  completedAt: string | null;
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

type ActivePlaybackSession = {
  lessonId: string;
  startedAtMs: number;
  startedAt: string;
  lastPositionSeconds: number;
};

type ProgressRetryAction = {
  lessonId: string;
  method: "PATCH" | "POST";
  url: string;
  body: string;
};

type WeeklyGoalResponse = {
  goal: WeeklyStudyGoal | null;
  progress: WeeklyGoalProgress | null;
};

type QueueSeekTarget = {
  lessonId: string;
  seconds: number;
};

type WorkspaceShellProps = {
  initialLessonId?: string | null;
};

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

function isLessonProgressStatus(value: unknown): value is LessonProgressStatus {
  return (
    value === "pending" ||
    value === "in_progress" ||
    value === "completed"
  );
}

class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super(`Request failed with status ${status}`);
  }
}

const railItems = [
  { id: "playlists", icon: "▣", label: "Playlists" },
  { id: "today", icon: "◷", label: "Hoje" },
  { id: "notes", icon: "✎", label: "Notas" },
  { id: "formulas", icon: "◇", label: "Fórmulas" },
  { id: "library", icon: "▤", label: "Acervo" },
  { id: "insights", icon: "✧", label: "Insights" },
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

function parseLessonProgress(value: unknown): LessonProgressDto {
  if (
    !isRecord(value) ||
    typeof value.lessonId !== "string" ||
    !isLessonProgressStatus(value.status) ||
    !isNonNegativeInteger(value.lastPositionSeconds) ||
    (typeof value.completedAt !== "string" && value.completedAt !== null)
  ) {
    throw new Error("Invalid lesson progress response");
  }
  return {
    lessonId: value.lessonId,
    status: value.status,
    lastPositionSeconds: value.lastPositionSeconds,
    completedAt: value.completedAt,
  };
}

function parseTodayQueue(value: unknown): TodayQueueItem[] {
    if (!isRecord(value) || !Array.isArray(value.items)) {
      throw new Error("Invalid today queue response");
    }

    return value.items.map((item: unknown) => {
      if (
        !isRecord(item) ||
        typeof item.lessonId !== "string" ||
        typeof item.playlistId !== "string" ||
        typeof item.title !== "string" ||
        !isLessonProgressStatus(item.progressStatus) ||
        !isNonNegativeInteger(item.lastPositionSeconds) ||
        (item.reason !== "resume" &&
          item.reason !== "review_due" &&
          item.reason !== "next_pending") ||
        typeof item.deepLinkUrl !== "string"
      ) {
        throw new Error("Invalid today queue response");
      }

      return {
        lessonId: item.lessonId,
        playlistId: item.playlistId,
        title: item.title,
        progressStatus: item.progressStatus,
        lastPositionSeconds: item.lastPositionSeconds,
        reason: item.reason,
        deepLinkUrl: item.deepLinkUrl,
      };
    });
  }

function parseWeeklyGoalResponse(value: unknown): WeeklyGoalResponse {
    if (!isRecord(value)) {
      throw new Error("Invalid weekly goal response");
    }

    const parseTargets = (candidate: unknown): WeeklyStudyGoal => {
      if (
        !isRecord(candidate) ||
        !isPositiveInteger(candidate.dailyTargetMinutes) ||
        !isPositiveInteger(candidate.weeklyTargetMinutes)
      ) {
        throw new Error("Invalid weekly goal response");
      }

      return {
        dailyTargetMinutes: candidate.dailyTargetMinutes,
        weeklyTargetMinutes: candidate.weeklyTargetMinutes,
      };
    };

    const goal =
      value.goal === null ? null : parseTargets(value.goal);
    let progress: WeeklyGoalProgress | null = null;
    if (value.progress !== null) {
      if (!isRecord(value.progress)) {
        throw new Error("Invalid weekly goal response");
      }
      const targets = parseTargets(value.progress);
      if (
        !isNonNegativeInteger(value.progress.todayMinutes) ||
        !isNonNegativeInteger(value.progress.weekMinutes)
      ) {
        throw new Error("Invalid weekly goal response");
      }
      progress = {
        ...targets,
        todayMinutes: value.progress.todayMinutes,
        weekMinutes: value.progress.weekMinutes,
      };
    }

  return { goal, progress };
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

function getProgressErrorMessage(error: unknown): string {
  if (error instanceof HttpStatusError && error.status === 400) {
    return "O progresso desta aula contém dados inválidos.";
  }
  if (error instanceof HttpStatusError && error.status === 404) {
    return "Esta aula não foi encontrada. Atualize a playlist e tente novamente.";
  }
  return "Não foi possível carregar ou salvar o progresso desta aula.";
}

function getProgressStatusLabel(status: LessonProgressStatus): string {
  switch (status) {
    case "pending":
      return "Pendente";
    case "in_progress":
      return "Em andamento";
    case "completed":
      return "Concluída";
  }
}

function getQueueReasonLabel(reason: TodayQueueItem["reason"]): string {
  switch (reason) {
    case "resume":
      return "Retomar aula";
    case "review_due":
      return "Revisão vencida";
    case "next_pending":
      return "Próxima aula";
  }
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

export default function WorkspaceShell({
  initialLessonId = null,
}: WorkspaceShellProps) {
  const [railCollapsed, setRailCollapsed] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [activeView, setActiveView] = useState<
    "playlists" | "today" | "notes"
  >(
    "playlists",
  );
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
  const [progressByLessonId, setProgressByLessonId] = useState<
    Record<string, LessonProgressDto>
  >({});
  const [progressLessonId, setProgressLessonId] = useState<string | null>(null);
  const [progressState, setProgressState] = useState<LoadState>("idle");
  const [progressError, setProgressError] = useState<string | null>(null);
  const [progressActionError, setProgressActionError] = useState<string | null>(
    null,
  );
  const [progressRetryAction, setProgressRetryAction] =
    useState<ProgressRetryAction | null>(null);
  const [progressActionBusy, setProgressActionBusy] = useState(false);
  const [todayQueue, setTodayQueue] = useState<TodayQueueItem[]>([]);
  const [todayQueueState, setTodayQueueState] = useState<LoadState>("idle");
  const [todayQueueError, setTodayQueueError] = useState<string | null>(null);
  const [todayQueueReloadKey, setTodayQueueReloadKey] = useState(0);
  const [weeklyGoal, setWeeklyGoal] = useState<WeeklyStudyGoal | null>(null);
  const [weeklyGoalProgress, setWeeklyGoalProgress] =
    useState<WeeklyGoalProgress | null>(null);
  const [weeklyGoalState, setWeeklyGoalState] = useState<LoadState>("idle");
  const [weeklyGoalError, setWeeklyGoalError] = useState<string | null>(null);
  const [weeklyGoalSaveError, setWeeklyGoalSaveError] = useState<string | null>(
    null,
  );
  const [weeklyGoalSaving, setWeeklyGoalSaving] = useState(false);
  const [weeklyGoalNotice, setWeeklyGoalNotice] = useState("");
  const [dailyGoalInput, setDailyGoalInput] = useState("30");
  const [weeklyGoalInput, setWeeklyGoalInput] = useState("150");
  const [queueSeekTarget, setQueueSeekTarget] =
    useState<QueueSeekTarget | null>(null);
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
  const [progressReloadKey, setProgressReloadKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [initialSeekSeconds] = useState<number | null>(() =>
    typeof window === "undefined"
      ? null
      : parseDeepLinkTimestamp(new URLSearchParams(window.location.search)),
  );
  const [deepLinkTargetLessonId, setDeepLinkTargetLessonId] = useState<
    string | null
  >(initialLessonId);
  const playbackSessionRef = useRef<ActivePlaybackSession | null>(null);
  const currentTimeRef = useRef(0);
  const noteElements = useRef(new Map<string, HTMLLIElement>());
  const notesRequestRevision = useRef(0);
  const queueSeekHandledRef = useRef<QueueSeekTarget | null>(null);
  const pendingTodayItemRef = useRef<TodayQueueItem | null>(null);
  const pendingDeepLinkLessonIdRef = useRef<string | null>(null);
  const initialRouteLookupRef = useRef<string | null>(null);
  const routeSelectionRef = useRef({
    playlists,
    selectedPlaylistId,
    lessons,
    lessonsState,
  });

  const selectedPlaylist =
    playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null;
  const selectedLesson =
    lessons.find((lesson) => lesson.id === selectedLessonId) ?? null;
  const selectedProgress = selectedLessonId
    ? progressByLessonId[selectedLessonId] ?? null
    : null;
  const selectedProgressState: LoadState = !selectedLessonId
    ? "idle"
    : progressLessonId === selectedLessonId
      ? progressState
      : "loading";
  const selectedInitialSeekSeconds =
    selectedLessonId === queueSeekTarget?.lessonId
      ? queueSeekTarget.seconds
      : selectedLessonId === deepLinkTargetLessonId &&
          initialSeekSeconds !== null
        ? initialSeekSeconds
        : selectedProgress && selectedProgress.lastPositionSeconds > 0
          ? selectedProgress.lastPositionSeconds
          : null;
  const canLoadPlayer =
    selectedLesson !== null &&
    selectedProgressState !== "loading" &&
    selectedProgressState !== "idle";
  const visibleNotes =
    notesLessonId === selectedLessonId ? notes : [];
  const visibleNotesState: LoadState = !selectedLessonId
    ? "idle"
    : notesLessonId === selectedLessonId
      ? notesState
      : "loading";
  const visibleNotesError =
    notesLessonId === selectedLessonId ? notesError : null;
  const workspaceExportInput: SummaryMindMapInput | null =
    selectedPlaylist &&
    lessonsState === "ready" &&
    (!selectedLessonId || visibleNotesState === "ready")
      ? {
          context: {
            kind: "playlist",
            title: selectedPlaylist.title,
            slug: normalizeTopicSlug(selectedPlaylist.title) || "workspace",
            referenceRoute: "/",
          },
          lessons: lessons.map((lesson) => ({
            title: lesson.title,
            position: lesson.position,
            notes:
              lesson.id === selectedLessonId
                ? visibleNotes.map((note) => ({
                    contentMarkdown: note.contentMd,
                    timestampSeconds: note.timestampSeconds,
                    deepLinkUrl:
                      note.timestampSeconds === null
                        ? `/lessons/${encodeURIComponent(lesson.id)}`
                        : `/lessons/${encodeURIComponent(lesson.id)}?t=${note.timestampSeconds}`,
                  }))
                : [],
          })),
          relatedTopics: [],
          resources: [],
        }
      : null;
  const {
    containerRef: playerContainerRef,
    isReady,
    isPlaying,
    currentTimeSeconds,
    activeNoteId,
    playerError,
    pauseAndCaptureTimestamp,
    seekTo,
  } = useYouTubePlayerSync({
    videoId:
      canLoadPlayer && selectedLesson && activeView !== "today"
        ? selectedLesson.youtubeVideoId
        : null,
    notes: visibleNotes,
    durationSeconds: selectedLesson?.durationSeconds,
    initialSeekSeconds: selectedInitialSeekSeconds,
  });
  const highlightedNoteId =
    activeNoteId ?? (isPlaying ? null : clickedNoteId);

  useEffect(() => {
    routeSelectionRef.current = {
      playlists,
      selectedPlaylistId,
      lessons,
      lessonsState,
    };
  }, [lessons, lessonsState, playlists, selectedPlaylistId]);

  const activateTodayLesson = useCallback(
    (lesson: PlaylistLesson, item: TodayQueueItem) => {
      selectedLessonIdRef.current = lesson.id;
      setSelectedLessonId(lesson.id);
      setDeepLinkTargetLessonId(lesson.id);
      setQueueSeekTarget({
        lessonId: lesson.id,
        seconds: item.lastPositionSeconds,
      });
      setClickedNoteId(null);
      setNoteEditor(null);
      setNoteActionError(null);
    },
    [],
  );

  useEffect(() => {
    if (
      !queueSeekTarget ||
      queueSeekTarget.lessonId !== selectedLessonId ||
      !isReady ||
      queueSeekHandledRef.current === queueSeekTarget
    ) {
      return;
    }

    queueSeekHandledRef.current = queueSeekTarget;
    seekTo(queueSeekTarget.seconds);
  }, [isReady, queueSeekTarget, seekTo, selectedLessonId]);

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
    if (activeView !== "today") {
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function loadTodayQueue() {
      try {
        const response = await fetch("/api/today-queue", {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new HttpStatusError(response.status);
        }

        const result = parseTodayQueue(await response.json());
        if (active) {
          setTodayQueue(result);
          setTodayQueueState("ready");
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setTodayQueueError("Não foi possível carregar a fila de hoje.");
          setTodayQueueState("error");
        }
      }
    }

    void loadTodayQueue();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeView, todayQueueReloadKey]);

  useEffect(() => {
    if (activeView !== "today") {
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function loadWeeklyGoal() {
      try {
        const response = await fetch("/api/weekly-goal", {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new HttpStatusError(response.status);
        }

        const result = parseWeeklyGoalResponse(await response.json());
        if (!active) {
          return;
        }

        setWeeklyGoal(result.goal);
        setWeeklyGoalProgress(result.progress);
        if (result.goal) {
          setDailyGoalInput(String(result.goal.dailyTargetMinutes));
          setWeeklyGoalInput(String(result.goal.weeklyTargetMinutes));
        }
        setWeeklyGoalState("ready");
      } catch {
        if (active && !controller.signal.aborted) {
          setWeeklyGoalError("Não foi possível carregar sua meta de estudo.");
          setWeeklyGoalState("error");
        }
      }
    }

    void loadWeeklyGoal();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeView, todayQueueReloadKey]);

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
        const pendingDeepLinkLessonId = pendingDeepLinkLessonIdRef.current;
        if (pendingDeepLinkLessonId) {
          const deepLinkLesson = result.lessons.find(
            (lesson) => lesson.id === pendingDeepLinkLessonId,
          );
          pendingDeepLinkLessonIdRef.current = null;
          if (deepLinkLesson) {
            selectedLessonIdRef.current = deepLinkLesson.id;
            setSelectedLessonId(deepLinkLesson.id);
            setDeepLinkTargetLessonId(deepLinkLesson.id);
          }
        }
        const pendingTodayItem = pendingTodayItemRef.current;
        if (pendingTodayItem?.playlistId === playlistId) {
          const pendingLesson = result.lessons.find(
            (lesson) => lesson.id === pendingTodayItem.lessonId,
          );
          pendingTodayItemRef.current = null;
          if (pendingLesson) {
            activateTodayLesson(pendingLesson, pendingTodayItem);
          } else {
            setNotice(
              "A aula não está disponível nesta playlist. Atualize a fila e tente novamente.",
            );
          }
        }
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
  }, [activateTodayLesson, selectedPlaylistId, lessonsReloadKey]);

  useEffect(() => {
    const routeSelection = routeSelectionRef.current;
    if (
      !initialLessonId ||
      playlistsState !== "ready" ||
      routeSelection.playlists.length === 0 ||
      initialRouteLookupRef.current === initialLessonId
    ) {
      return;
    }

    const lessonId = initialLessonId;
    const controller = new AbortController();
    let active = true;
    initialRouteLookupRef.current = lessonId;

    async function locateDeepLinkedLesson() {
      try {
        for (const playlist of routeSelection.playlists) {
          const response = await fetch(
            `/api/playlists/${encodeURIComponent(playlist.id)}/lessons`,
            { signal: controller.signal },
          );
          if (response.status === 404) {
            continue;
          }
          if (!response.ok) {
            throw new HttpStatusError(response.status);
          }

          const result = parseLessons(await response.json());
          if (!result.lessons.some((lesson) => lesson.id === lessonId)) {
            continue;
          }
          if (!active) {
            return;
          }

          setActiveView("playlists");
          setDeepLinkTargetLessonId(lessonId);
          const currentSelection = routeSelectionRef.current;
          if (
            playlist.id === currentSelection.selectedPlaylistId &&
            currentSelection.lessonsState === "ready"
          ) {
            const linkedLesson = currentSelection.lessons.find(
              (lesson) => lesson.id === lessonId,
            );
            if (linkedLesson) {
              selectedLessonIdRef.current = lessonId;
              setSelectedLessonId(lessonId);
            }
          } else {
            pendingDeepLinkLessonIdRef.current = lessonId;
            setSelectedPlaylistId(playlist.id);
          }
          return;
        }

        if (active) {
          setNotice("A aula deste link não foi encontrada no seu workspace.");
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setNotice("Não foi possível abrir esta aula. Tente novamente.");
        }
      }
    }

    void locateDeepLinkedLesson();
    return () => {
      active = false;
      controller.abort();
    };
  }, [initialLessonId, playlistsState]);

  useEffect(() => {
    if (!selectedLessonId) {
      return;
    }

    const lessonId = selectedLessonId;
    const controller = new AbortController();
    let active = true;

    async function loadProgress() {
      setProgressLessonId(lessonId);
      setProgressState("loading");
      setProgressError(null);
      setProgressActionError(null);
      setProgressRetryAction(null);
      try {
        const response = await fetch(
          `/api/lessons/${encodeURIComponent(lessonId)}/progress`,
          { signal: controller.signal },
        );
        if (!response.ok) {
          throw new HttpStatusError(response.status);
        }

        const result = parseLessonProgress(await response.json());
        if (!active || result.lessonId !== lessonId) {
          return;
        }

        setProgressByLessonId((current) => ({
          ...current,
          [lessonId]: result,
        }));
        setProgressState("ready");
      } catch (error) {
        if (active && !controller.signal.aborted) {
          setProgressError(getProgressErrorMessage(error));
          setProgressState("error");
        }
      }
    }

    void loadProgress();
    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedLessonId, progressReloadKey]);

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

  useLayoutEffect(() => {
    currentTimeRef.current = Math.max(0, Math.floor(currentTimeSeconds));
    const session = playbackSessionRef.current;
    if (session?.lessonId === selectedLessonId) {
      session.lastPositionSeconds = currentTimeRef.current;
    }
  }, [currentTimeSeconds, selectedLessonId]);

  useEffect(() => {
    if (!selectedLessonId || !isPlaying) {
      return;
    }

    const startedAtMs = Date.now();
    const session: ActivePlaybackSession = {
      lessonId: selectedLessonId,
      startedAtMs,
      startedAt: new Date(startedAtMs).toISOString(),
      lastPositionSeconds: currentTimeRef.current,
    };
    playbackSessionRef.current = session;

    return () => {
      if (playbackSessionRef.current !== session) {
        return;
      }
      playbackSessionRef.current = null;

      if (session.lastPositionSeconds > 0) {
        void (async () => {
          try {
            const response = await fetch(
              `/api/lessons/${encodeURIComponent(session.lessonId)}/progress`,
              {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  lastPositionSeconds: session.lastPositionSeconds,
                }),
              },
            );
            if (!response.ok) {
              throw new HttpStatusError(response.status);
            }

            const result = parseLessonProgress(await response.json());
            if (result.lessonId !== session.lessonId) {
              throw new Error("Invalid lesson progress response");
            }
            setProgressByLessonId((current) => ({
              ...current,
              [session.lessonId]: result,
            }));
          } catch (error) {
            if (selectedLessonIdRef.current === session.lessonId) {
              setProgressActionError(getProgressErrorMessage(error));
              setProgressRetryAction({
                lessonId: session.lessonId,
                method: "PATCH",
                url: `/api/lessons/${encodeURIComponent(session.lessonId)}/progress`,
                body: JSON.stringify({
                  lastPositionSeconds: session.lastPositionSeconds,
                }),
              });
            }
          }
        })();
      }

      const durationSeconds = Math.floor(
        (Date.now() - session.startedAtMs) / 1000,
      );
      if (durationSeconds > 0) {
        void (async () => {
          try {
            const response = await fetch("/api/study-sessions", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                lessonId: session.lessonId,
                durationSeconds,
                startedAt: session.startedAt,
              }),
            });
            if (!response.ok) {
              throw new HttpStatusError(response.status);
            }
            setProgressByLessonId((current) => {
              const lessonProgress = current[session.lessonId];
              if (!lessonProgress || lessonProgress.status !== "pending") {
                return current;
              }
              return {
                ...current,
                [session.lessonId]: {
                  ...lessonProgress,
                  status: "in_progress",
                  completedAt: null,
                },
              };
            });
          } catch (error) {
            if (selectedLessonIdRef.current === session.lessonId) {
              setProgressActionError(getProgressErrorMessage(error));
              setProgressRetryAction({
                lessonId: session.lessonId,
                method: "POST",
                url: "/api/study-sessions",
                body: JSON.stringify({
                  lessonId: session.lessonId,
                  durationSeconds,
                  startedAt: session.startedAt,
                }),
              });
            }
          }
        })();
      }
    };
  }, [isPlaying, selectedLessonId]);

  useEffect(() => {
    if (!highlightedNoteId) {
      return;
    }
    noteElements.current
      .get(highlightedNoteId)
      ?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [highlightedNoteId]);

  async function updateLessonStatus(status: LessonProgressStatus) {
    if (!selectedLessonId || progressActionBusy) {
      return;
    }

    const lessonId = selectedLessonId;
    setProgressActionBusy(true);
    setProgressActionError(null);
    try {
      const response = await fetch(
        `/api/lessons/${encodeURIComponent(lessonId)}/progress`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      if (!response.ok) {
        throw new HttpStatusError(response.status);
      }

      const result = parseLessonProgress(await response.json());
      if (result.lessonId !== lessonId) {
        throw new Error("Invalid lesson progress response");
      }
      if (selectedLessonIdRef.current === lessonId) {
        setProgressByLessonId((current) => ({
          ...current,
          [lessonId]: result,
        }));
        setProgressActionError(null);
        setProgressRetryAction(null);
      }
    } catch (error) {
      if (selectedLessonIdRef.current === lessonId) {
        setProgressActionError(getProgressErrorMessage(error));
        setProgressRetryAction({
          lessonId,
          method: "PATCH",
          url: `/api/lessons/${encodeURIComponent(lessonId)}/progress`,
          body: JSON.stringify({ status }),
        });
      }
    } finally {
      setProgressActionBusy(false);
    }
  }

  async function retryProgressAction() {
    const action = progressRetryAction;
    if (!action || progressActionBusy) {
      return;
    }

    setProgressActionBusy(true);
    try {
      const response = await fetch(action.url, {
        method: action.method,
        headers: { "content-type": "application/json" },
        body: action.body,
      });
      if (!response.ok) {
        throw new HttpStatusError(response.status);
      }

      if (action.method === "PATCH") {
        const result = parseLessonProgress(await response.json());
        if (result.lessonId !== action.lessonId) {
          throw new Error("Invalid lesson progress response");
        }
        setProgressByLessonId((current) => ({
          ...current,
          [action.lessonId]: result,
        }));
      } else {
        setProgressByLessonId((current) => {
          const lessonProgress = current[action.lessonId];
          if (!lessonProgress || lessonProgress.status !== "pending") {
            return current;
          }
          return {
            ...current,
            [action.lessonId]: {
              ...lessonProgress,
              status: "in_progress",
              completedAt: null,
            },
          };
        });
      }
      if (selectedLessonIdRef.current === action.lessonId) {
        setProgressActionError(null);
        setProgressRetryAction(null);
      }
    } catch (error) {
      if (selectedLessonIdRef.current === action.lessonId) {
        setProgressActionError(getProgressErrorMessage(error));
      }
    } finally {
      setProgressActionBusy(false);
    }
  }

  function refreshTodayData() {
    setTodayQueueState("loading");
    setTodayQueueError(null);
    setWeeklyGoalState("loading");
    setWeeklyGoalError(null);
    setWeeklyGoalSaveError(null);
    setWeeklyGoalNotice("");
    setTodayQueueReloadKey((key) => key + 1);
  }

  function openTodayView() {
    setActiveView("today");
    refreshTodayData();
  }

  async function saveWeeklyGoal() {
    if (weeklyGoalSaving) {
      return;
    }

    const goal = {
      dailyTargetMinutes: Number(dailyGoalInput),
      weeklyTargetMinutes: Number(weeklyGoalInput),
    };
    if (
      !isPositiveInteger(goal.dailyTargetMinutes) ||
      !isPositiveInteger(goal.weeklyTargetMinutes)
    ) {
      setWeeklyGoalSaveError("Informe metas em minutos como números inteiros positivos.");
      setWeeklyGoalNotice("");
      return;
    }

    setWeeklyGoalSaving(true);
    setWeeklyGoalSaveError(null);
    setWeeklyGoalNotice("");
    try {
      const response = await fetch("/api/weekly-goal", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(goal),
      });
      if (!response.ok) {
        throw new HttpStatusError(response.status);
      }

      const result = parseWeeklyGoalResponse(await response.json());
      if (!result.goal || !result.progress) {
        throw new Error("Weekly goal update response is incomplete");
      }
      setWeeklyGoal(result.goal);
      setWeeklyGoalProgress(result.progress);
      setWeeklyGoalState("ready");
      setWeeklyGoalError(null);
      setDailyGoalInput(String(goal.dailyTargetMinutes));
      setWeeklyGoalInput(String(goal.weeklyTargetMinutes));
      setWeeklyGoalNotice("Meta salva.");
    } catch (error) {
      setWeeklyGoalSaveError(
        error instanceof HttpStatusError && error.status === 400
          ? "Informe metas em minutos como números inteiros positivos."
          : "Não foi possível salvar sua meta. Tente novamente.",
      );
    } finally {
      setWeeklyGoalSaving(false);
    }
  }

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

  function openTodayQueueItem(item: TodayQueueItem) {
    setActiveView("playlists");
    if (selectedPlaylistId === item.playlistId && lessonsState === "ready") {
      const lesson = lessons.find(
        (candidate) => candidate.id === item.lessonId,
      );
      if (lesson) {
        activateTodayLesson(lesson, item);
      } else {
        setNotice(
          "A aula não está disponível nesta playlist. Atualize a fila e tente novamente.",
        );
      }
      return;
    }

    pendingTodayItemRef.current = item;
    setSelectedPlaylistId(item.playlistId);
    if (selectedPlaylistId !== item.playlistId) {
      selectedLessonIdRef.current = null;
      setSelectedLessonId(null);
    } else if (lessonsState !== "loading") {
      setLessonsReloadKey((key) => key + 1);
    }
  }

  function selectPlaylist(playlist: WorkspacePlaylist) {
    setActiveView("playlists");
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
    setActiveView("playlists");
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

    setActiveView("playlists");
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
          <Image
            className={styles.brandLogo}
            src="/brand/id_horizontal_positiva.png"
            alt="Aprendendo Tecnologia"
            width={186}
            height={60}
            priority
          />
        </Link>

        <nav className={styles.topbarNavigation} aria-label="Navegação do workspace">
          <div className={styles.topbarNavItems}>
            <Link className={styles.topbarNavLink} href="/">
              Workspace
            </Link>
            <button
              className={styles.topbarNavAction}
              type="button"
              onClick={openTodayView}
            >
              Fila Hoje
            </button>
            <span
              className={styles.topbarNavDisabled}
              role="link"
              aria-disabled="true"
              title="Acesse o Hub de Tópicos pelos marcadores #/@ nas notas."
            >
              Hub de Tópicos
            </span>
            <button
              className={styles.topbarNavAction}
              type="button"
              onClick={openTodayView}
            >
              Metas Semanais
            </button>
          </div>
          <SummaryExportMenu input={workspaceExportInput} />
        </nav>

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

      <div className={`${styles.workspaceGrid} ${railCollapsed ? styles.railCollapsed : ""} ${dockOpen ? "" : styles.dockCollapsed} ${activeView === "today" ? styles.todayActive : ""} ${activeView === "notes" ? styles.notesActive : ""}`}>
        <nav className={styles.rail} aria-label="Navegação principal">
          <div className={styles.railItems}>
            {railItems.map((item) => {
              const isActive =
                (item.id === "today" && activeView === "today") ||
                (item.id === "playlists" && activeView === "playlists") ||
                (item.id === "notes" && activeView === "notes");
              return (
                <button
                  key={item.id}
                  className={`${styles.railItem} ${isActive ? styles.railItemActive : ""}`}
                  type="button"
                  aria-label={item.label}
                  aria-current={isActive ? "page" : undefined}
                  title={railCollapsed ? item.label : undefined}
                  onClick={() => {
                    if (item.id === "today") {
                      openTodayView();
                    } else if (item.id === "playlists") {
                      setActiveView("playlists");
                    } else if (item.id === "notes") {
                      setActiveView("notes");
                    }
                  }}
                >
                  <span className={styles.railIcon} aria-hidden="true">{item.icon}</span>
                  {!railCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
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

        <aside
          className={styles.secondaryColumn}
          aria-label={
            activeView === "today"
              ? "Fila Hoje e meta"
              : activeView === "notes"
                ? "Notas da trilha"
                : "Playlist e aulas"
          }
        >
          {activeView === "today" ? (
            <div className={styles.todayPanel}>
              <div className={styles.secondaryHeader}>
                <div>
                  <span className={styles.cardEyebrow}>SEU WORKSPACE</span>
                  <h1>Hoje</h1>
                </div>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="Atualizar dados de hoje"
                  onClick={refreshTodayData}
                >
                  ↻
                </button>
              </div>

              <div className={styles.todayQueueSection}>
                <div className={styles.todaySectionHeading}>
                  <span>FILA DE ESTUDO</span>
                  {todayQueueState === "ready" && (
                    <span className={styles.tabular}>{todayQueue.length}</span>
                  )}
                </div>
                {todayQueueState === "loading" && (
                  <p className={styles.loadMessage} role="status">
                    Carregando fila de hoje…
                  </p>
                )}
                {todayQueueState === "error" && (
                  <div className={styles.todayError} role="alert">
                    <span>{todayQueueError}</span>
                    <button
                      className={styles.retryButton}
                      type="button"
                      aria-label="Recarregar fila de hoje"
                      onClick={refreshTodayData}
                    >
                      Tentar novamente
                    </button>
                  </div>
                )}
                {todayQueueState === "ready" && todayQueue.length === 0 && (
                  <div className={styles.todayEmptyState}>
                    <strong>Sua fila de hoje está vazia.</strong>
                    <p>As aulas para retomar e revisar aparecerão aqui.</p>
                  </div>
                )}
                {todayQueueState === "ready" && todayQueue.length > 0 && (
                  <div className={styles.todayQueueList}>
                    {todayQueue.map((item) => (
                      <button
                        key={`${item.lessonId}-${item.reason}`}
                        className={styles.todayQueueItem}
                        type="button"
                        aria-label={`${item.title} · ${getQueueReasonLabel(item.reason)}`}
                        onClick={() => openTodayQueueItem(item)}
                      >
                        <span className={styles.todayQueueMarker} aria-hidden="true">
                          {item.reason === "resume" ? "↻" : item.reason === "review_due" ? "◷" : "→"}
                        </span>
                        <span className={styles.todayQueueCopy}>
                          <strong>{item.title}</strong>
                          <small>{getQueueReasonLabel(item.reason)}</small>
                          {item.lastPositionSeconds > 0 && (
                            <small className={styles.tabular}>
                              Retomar em {formatDuration(item.lastPositionSeconds)}
                            </small>
                          )}
                        </span>
                        <span className={styles.todayQueueArrow} aria-hidden="true">›</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <section className={styles.weeklyGoalPanel} aria-label="Meta de estudo">
                <div className={styles.todaySectionHeading}>
                  <span>META DE ESTUDO</span>
                  {weeklyGoalState === "loading" && (
                    <span className={styles.goalLoadingDot} aria-label="Carregando meta" />
                  )}
                </div>
                {weeklyGoalState === "error" && (
                  <div className={styles.todayError} role="alert">
                    <span>{weeklyGoalError}</span>
                    <button
                      className={styles.retryButton}
                      type="button"
                      onClick={refreshTodayData}
                    >
                      Tentar novamente
                    </button>
                  </div>
                )}
                {weeklyGoalProgress ? (
                  <div className={styles.goalProgress}>
                    <div className={styles.goalProgressLine}>
                      <span>Hoje</span>
                      <strong className={styles.tabular}>
                        {weeklyGoalProgress.todayMinutes} / {weeklyGoalProgress.dailyTargetMinutes} min
                      </strong>
                    </div>
                    <div
                      className={styles.goalTrack}
                      role="progressbar"
                      aria-label="Progresso da meta diária"
                      aria-valuemin={0}
                      aria-valuemax={weeklyGoalProgress.dailyTargetMinutes}
                      aria-valuenow={Math.min(
                        weeklyGoalProgress.todayMinutes,
                        weeklyGoalProgress.dailyTargetMinutes,
                      )}
                    >
                      <span
                        style={{
                          width: `${Math.min(100, (weeklyGoalProgress.todayMinutes / weeklyGoalProgress.dailyTargetMinutes) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className={styles.goalProgressLine}>
                      <span>Semana</span>
                      <strong className={styles.tabular}>
                        {weeklyGoalProgress.weekMinutes} / {weeklyGoalProgress.weeklyTargetMinutes} min
                      </strong>
                    </div>
                    <div
                      className={styles.goalTrack}
                      role="progressbar"
                      aria-label="Progresso da meta semanal"
                      aria-valuemin={0}
                      aria-valuemax={weeklyGoalProgress.weeklyTargetMinutes}
                      aria-valuenow={Math.min(
                        weeklyGoalProgress.weekMinutes,
                        weeklyGoalProgress.weeklyTargetMinutes,
                      )}
                    >
                      <span
                        style={{
                          width: `${Math.min(100, (weeklyGoalProgress.weekMinutes / weeklyGoalProgress.weeklyTargetMinutes) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  weeklyGoalState === "ready" && (
                    <p className={styles.goalHint}>
                      Defina uma meta diária e semanal para acompanhar seu ritmo.
                    </p>
                  )
                )}

                <form
                  className={styles.weeklyGoalForm}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveWeeklyGoal();
                  }}
                >
                  <label>
                    <span>Meta diária (minutos)</span>
                    <input
                      aria-label="Meta diária (minutos)"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={dailyGoalInput}
                      onChange={(event) => setDailyGoalInput(event.target.value)}
                    />
                  </label>
                  <label>
                    <span>Meta semanal (minutos)</span>
                    <input
                      aria-label="Meta semanal (minutos)"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={weeklyGoalInput}
                      onChange={(event) => setWeeklyGoalInput(event.target.value)}
                    />
                  </label>
                  <button
                    className={styles.goalSaveButton}
                    type="submit"
                    disabled={weeklyGoalSaving || weeklyGoalState === "loading"}
                  >
                    {weeklyGoalSaving ? "Salvando…" : "Salvar meta"}
                  </button>
                </form>
                {weeklyGoalSaveError && (
                  <div className={styles.todayError} role="alert">
                    <span>{weeklyGoalSaveError}</span>
                    <button
                      className={styles.retryButton}
                      type="button"
                      disabled={weeklyGoalSaving}
                      onClick={() => void saveWeeklyGoal()}
                    >
                      Tentar novamente
                    </button>
                  </div>
                )}
                {weeklyGoalNotice && (
                  <p className={styles.goalSavedNotice} role="status">
                    {weeklyGoalNotice}
                  </p>
                )}
                {weeklyGoal && weeklyGoalProgress === null && (
                  <span className={styles.goalConfiguredNotice}>
                    Meta configurada
                  </span>
                )}
              </section>
            </div>
          ) : activeView === "notes" ? (
            <PlaylistNotesPanel
              playlistId={selectedPlaylistId}
              lessonId={selectedLesson?.id ?? null}
              lessonTitle={selectedLesson?.title ?? null}
              lessonPosition={selectedLesson?.position ?? null}
              lessonNoteCount={visibleNotes.length}
              playerError={playerError}
              pauseAndCaptureTimestamp={pauseAndCaptureTimestamp}
              onSeekNote={seekToNote}
              onNoteCreated={(item) => {
                if (selectedLessonIdRef.current !== item.lessonId) {
                  return;
                }
                notesRequestRevision.current += 1;
                setNotes((current) =>
                  sortLessonNotes([
                    ...current.filter((note) => note.id !== item.id),
                    item,
                  ]),
                );
                setNotesLessonId(item.lessonId);
                setNotesState("ready");
                setNotesError(null);
              }}
            />
          ) : (
            <>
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
                  {lessons.map((lesson) => {
                    const lessonProgress = progressByLessonId[lesson.id];
                    return (
                      <button
                        key={lesson.id}
                        className={`${styles.lessonItem} ${selectedLessonId === lesson.id ? styles.lessonItemActive : ""}`}
                        type="button"
                        aria-label={`${formatPosition(lesson.position)} ${lesson.title} ${formatDuration(lesson.durationSeconds)}`}
                        aria-pressed={selectedLessonId === lesson.id}
                        onClick={() => {
                          selectedLessonIdRef.current = lesson.id;
                          if (
                            initialSeekSeconds !== null &&
                            deepLinkTargetLessonId === null
                          ) {
                            setDeepLinkTargetLessonId(lesson.id);
                          }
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
                          {lessonProgress && (
                            <small className={styles.lessonProgressStatus}>
                              {getProgressStatusLabel(lessonProgress.status)}
                            </small>
                          )}
                        </span>
                        {selectedLessonId === lesson.id && (
                          <span className={styles.nowPlaying} aria-label="Aula selecionada" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
            </>
          )}
        </aside>

        <section className={styles.canvas} aria-label="Área de estudo">
          {activeView === "today" ? (
            <div className={styles.todayOverview}>
              <div className={styles.canvasTopline}>
                <div className={styles.breadcrumbs}>
                  <span>Workspace</span>
                  <span aria-hidden="true">/</span>
                  <strong>Hoje</strong>
                </div>
              </div>
              <div className={styles.canvasHeading}>
                <div>
                  <p className={styles.lessonOverline}>PLANO DE ESTUDO</p>
                  <h2>Seu foco para hoje</h2>
                  <p className={styles.lessonByline}>
                    Retome de onde parou, revise conteúdos vencidos e avance na trilha.
                  </p>
                </div>
              </div>
              {todayQueueState === "loading" ? (
                <div className={styles.canvasLoadState} role="status">
                  Preparando sua fila de estudo…
                </div>
              ) : todayQueueState === "error" ? (
                <div className={styles.canvasLoadState} role="alert">
                  A fila de hoje está temporariamente indisponível. Tente novamente
                  pela coluna ao lado.
                </div>
              ) : (
                <>
                  <div className={styles.todayOverviewGrid}>
                    <article className={styles.todayMetricCard}>
                      <span className={styles.cardEyebrow}>RETOMADAS</span>
                      <strong className={styles.tabular}>
                        {todayQueue.filter((item) => item.reason === "resume").length}
                      </strong>
                      <small>Aulas em andamento</small>
                    </article>
                    <article className={styles.todayMetricCard}>
                      <span className={styles.cardEyebrow}>REVISÕES</span>
                      <strong className={styles.tabular}>
                        {todayQueue.filter((item) => item.reason === "review_due").length}
                      </strong>
                      <small>Revisões vencidas</small>
                    </article>
                    <article className={styles.todayMetricCard}>
                      <span className={styles.cardEyebrow}>PRÓXIMAS</span>
                      <strong className={styles.tabular}>
                        {todayQueue.filter((item) => item.reason === "next_pending").length}
                      </strong>
                      <small>Aulas pendentes</small>
                    </article>
                  </div>
                  <section className={styles.todayFocusCard}>
                    <span className={styles.sectionIcon} aria-hidden="true">◷</span>
                    <div>
                      <h3>
                        {todayQueue.length > 0
                          ? `${todayQueue.length} ${todayQueue.length === 1 ? "aula na fila" : "aulas na fila"}`
                          : "Sua fila de hoje está vazia"}
                      </h3>
                      <p>
                        {todayQueue.length > 0
                          ? "Escolha uma aula na coluna Hoje para abrir o player e continuar."
                          : "Importe uma playlist ou conclua uma aula para receber sugestões determinísticas."}
                      </p>
                    </div>
                  </section>
                  {weeklyGoalProgress && (
                    <section className={styles.todayCanvasGoal}>
                      <div>
                        <span className={styles.cardEyebrow}>SEU RITMO NESTA SEMANA</span>
                        <strong className={styles.tabular}>
                          {weeklyGoalProgress.weekMinutes} de {weeklyGoalProgress.weeklyTargetMinutes} min
                        </strong>
                      </div>
                      <p>
                        Hoje:{" "}
                        <span className={styles.tabular}>
                          {weeklyGoalProgress.todayMinutes} de {weeklyGoalProgress.dailyTargetMinutes} min
                        </span>
                      </p>
                    </section>
                  )}
                </>
              )}
            </div>
          ) : selectedPlaylist ? (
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

              {selectedLesson && (
                <section
                  className={styles.progressPanel}
                  aria-label="Progresso da aula"
                >
                  {selectedProgressState === "loading" && (
                    <p className={styles.progressMessage} role="status">
                      Carregando progresso…
                    </p>
                  )}
                  {selectedProgressState === "error" && (
                    <div className={styles.progressError} role="alert">
                      <span>{progressError}</span>
                      <button
                        className={styles.retryButton}
                        type="button"
                        onClick={() =>
                          setProgressReloadKey((key) => key + 1)
                        }
                      >
                        Tentar novamente
                      </button>
                    </div>
                  )}
                  {selectedProgressState === "ready" && selectedProgress && (
                    <label className={styles.progressSelectLabel}>
                      <span>Status da aula</span>
                      <select
                        aria-label="Status da aula"
                        value={selectedProgress.status}
                        disabled={progressActionBusy}
                        onChange={(event) => {
                          const status = event.currentTarget.value;
                          if (isLessonProgressStatus(status)) {
                            void updateLessonStatus(status);
                          }
                        }}
                      >
                        <option value="pending">Pendente</option>
                        <option value="in_progress">Em andamento</option>
                        <option value="completed">Concluída</option>
                      </select>
                    </label>
                  )}
                  {progressActionError && (
                    <div className={styles.progressError} role="alert">
                      <span>{progressActionError}</span>
                      {progressRetryAction && (
                        <button
                          className={styles.retryButton}
                          type="button"
                          disabled={progressActionBusy}
                          onClick={() => void retryProgressAction()}
                        >
                          Tentar novamente
                        </button>
                      )}
                    </div>
                  )}
                  {selectedProgressState === "ready" &&
                    selectedProgress &&
                    selectedProgress.lastPositionSeconds > 0 &&
                    !(
                      selectedLessonId === queueSeekTarget?.lessonId ||
                      (selectedLessonId === deepLinkTargetLessonId &&
                        initialSeekSeconds !== null)
                    ) && (
                      <p className={styles.resumeNotice} role="status">
                        Retomando de{" "}
                        <span className={styles.tabular}>
                          {formatDuration(selectedProgress.lastPositionSeconds)}
                        </span>
                        .
                      </p>
                    )}
                </section>
              )}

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
                      <TopicMarkerLinks contentMarkdown={note.contentMd} />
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