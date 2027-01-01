"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  captureTimestampOnPause,
  resolveActiveNoteId,
  type LessonTimestampNote,
} from "../domain/notes/lesson-notes";

const YOUTUBE_IFRAME_API_URL = "https://www.youtube.com/iframe_api";
const PLAYER_POLL_INTERVAL_MS = 500;

type YouTubePlayerError = "embed_blocked" | "api_unavailable" | null;

type YouTubePlayer = {
  destroy: () => void;
  getCurrentTime: () => number;
  pauseVideo: () => void;
  playVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
};

type YouTubePlayerStateChange = {
  data: number;
  target: YouTubePlayer;
};

type YouTubePlayerErrorEvent = {
  data: number;
};

type YouTubePlayerOptions = {
  videoId: string;
  playerVars: {
    enablejsapi: 1;
    playsinline: 1;
    rel: 0;
  };
  events: {
    onError: (event: YouTubePlayerErrorEvent) => void;
    onReady: (event: { target: YouTubePlayer }) => void;
    onStateChange: (event: YouTubePlayerStateChange) => void;
  };
};

type YouTubeApi = {
  Player: new (
    target: HTMLDivElement,
    options: YouTubePlayerOptions,
  ) => YouTubePlayer;
  PlayerState: {
    ENDED: number;
    PAUSED: number;
    PLAYING: number;
  };
};

type YouTubeWindow = Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};

type PlayerViewState = {
  videoId: string | null;
  isReady: boolean;
  isPlaying: boolean;
  currentTimeSeconds: number;
  playerError: YouTubePlayerError;
};

export type UseYouTubePlayerSyncOptions = {
  videoId: string | null;
  notes: readonly LessonTimestampNote[];
  durationSeconds?: number;
  windowSeconds?: number;
  initialSeekSeconds?: number | null;
};

export type UseYouTubePlayerSyncResult = {
  containerRef: RefObject<HTMLDivElement | null>;
  isReady: boolean;
  isPlaying: boolean;
  currentTimeSeconds: number;
  activeNoteId: string | null;
  playerError: YouTubePlayerError;
  pauseAndCaptureTimestamp: () => number | null;
  seekTo: (seconds: number) => void;
  play: () => void;
};

let playerApiPromise: Promise<YouTubeApi> | null = null;

function loadYouTubeIframeApi(): Promise<YouTubeApi> {
  const youtubeWindow = window as YouTubeWindow;
  if (youtubeWindow.YT?.Player) {
    return Promise.resolve(youtubeWindow.YT);
  }

  if (playerApiPromise) {
    return playerApiPromise;
  }

  playerApiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    let settled = false;
    const script = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_URL}"]`,
    );
    const previousReadyHandler = youtubeWindow.onYouTubeIframeAPIReady;

    function finishWithApi() {
      if (settled) {
        return;
      }

      const api = youtubeWindow.YT;
      if (!api?.Player) {
        fail();
        return;
      }

      settled = true;
      window.clearTimeout(timeoutId);
      resolve(api);
    }

    function fail() {
      if (settled) {
        return;
      }

      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error("YouTube IFrame Player API unavailable"));
    }

    const timeoutId = window.setTimeout(fail, 15_000);
    youtubeWindow.onYouTubeIframeAPIReady = () => {
      try {
        previousReadyHandler?.();
      } finally {
        finishWithApi();
      }
    };

    if (script) {
      script.addEventListener("error", fail, { once: true });
      script.addEventListener("load", finishWithApi, { once: true });
      return;
    }

    const apiScript = document.createElement("script");
    apiScript.src = YOUTUBE_IFRAME_API_URL;
    apiScript.async = true;
    apiScript.addEventListener("error", fail, { once: true });
    document.head.appendChild(apiScript);
  });

  return playerApiPromise;
}

function capturePlayerTime(player: YouTubePlayer): number {
  const currentTime = player.getCurrentTime();
  return Number.isFinite(currentTime) ? currentTime : 0;
}

export function useYouTubePlayerSync({
  videoId,
  notes,
  durationSeconds,
  windowSeconds = 4,
  initialSeekSeconds,
}: UseYouTubePlayerSyncOptions): UseYouTubePlayerSyncResult {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const playerVideoIdRef = useRef<string | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const initialSeekVideoIdRef = useRef<string | null>(null);
  const initialSeekSecondsRef = useRef(initialSeekSeconds);
  const durationSecondsRef = useRef(durationSeconds);
  const [playerView, setPlayerView] = useState<PlayerViewState>({
    videoId: null,
    isReady: false,
    isPlaying: false,
    currentTimeSeconds: 0,
    playerError: null,
  });

  useLayoutEffect(() => {
    initialSeekSecondsRef.current = initialSeekSeconds;
    durationSecondsRef.current = durationSeconds;
  }, [durationSeconds, initialSeekSeconds]);

  const stateMatchesVideo = playerView.videoId === videoId && videoId !== null;
  const isReady = stateMatchesVideo && playerView.isReady;
  const isPlaying = stateMatchesVideo && playerView.isPlaying;
  const currentTimeSeconds = stateMatchesVideo
    ? playerView.currentTimeSeconds
    : 0;
  const playerError = stateMatchesVideo ? playerView.playerError : null;
  const activeNoteId = useMemo(
    () =>
      isReady
        ? resolveActiveNoteId(notes, currentTimeSeconds, windowSeconds)
        : null,
    [currentTimeSeconds, isReady, notes, windowSeconds],
  );

  useEffect(() => {
    if (!videoId || !containerRef.current) {
      return;
    }

    let active = true;
    const target = containerRef.current;

    if (initialSeekVideoIdRef.current !== videoId) {
      const requestedSeek = initialSeekSecondsRef.current;
      pendingSeekRef.current =
        requestedSeek === null || requestedSeek === undefined
          ? null
          : captureTimestampOnPause(
              requestedSeek,
              durationSecondsRef.current,
            );
      initialSeekVideoIdRef.current = videoId;
    } else {
      pendingSeekRef.current = null;
    }

    void loadYouTubeIframeApi()
      .then((api) => {
        if (!active) {
          return;
        }

        const player = new api.Player(target, {
          videoId,
          playerVars: {
            enablejsapi: 1,
            playsinline: 1,
            rel: 0,
          },
          events: {
            onReady: (event) => {
              if (!active) {
                return;
              }

              playerRef.current = event.target;
              playerVideoIdRef.current = videoId;
              setPlayerView({
                videoId,
                isReady: true,
                isPlaying: false,
                currentTimeSeconds: 0,
                playerError: null,
              });

              const pendingSeek = pendingSeekRef.current;
              if (pendingSeek !== null) {
                pendingSeekRef.current = null;
                try {
                  event.target.seekTo(pendingSeek, true);
                  setPlayerView((current) =>
                    current.videoId === videoId
                      ? { ...current, currentTimeSeconds: pendingSeek }
                      : current,
                  );
                } catch {
                  setPlayerView((current) =>
                    current.videoId === videoId
                      ? {
                          ...current,
                          isReady: false,
                          isPlaying: false,
                          playerError: "api_unavailable",
                        }
                      : current,
                  );
                }
              }
            },
            onStateChange: (event) => {
              if (!active) {
                return;
              }

              const playing = event.data === api.PlayerState.PLAYING;
              let currentTime = 0;
              try {
                currentTime = capturePlayerTime(event.target);
              } catch {
                setPlayerView((current) =>
                  current.videoId === videoId
                    ? {
                        ...current,
                        isReady: false,
                        isPlaying: false,
                        playerError: "api_unavailable",
                      }
                    : current,
                );
                return;
              }

              setPlayerView((current) =>
                current.videoId === videoId
                  ? {
                      ...current,
                      isReady: true,
                      isPlaying: playing,
                      currentTimeSeconds: currentTime,
                    }
                  : current,
              );
            },
            onError: (event) => {
              if (!active) {
                return;
              }

              setPlayerView({
                videoId,
                isReady: false,
                isPlaying: false,
                currentTimeSeconds: 0,
                playerError:
                  event.data === 101 || event.data === 150
                    ? "embed_blocked"
                    : "api_unavailable",
              });
            },
          },
        });

        playerRef.current = player;
        playerVideoIdRef.current = videoId;
      })
      .catch(() => {
        if (active) {
          setPlayerView({
            videoId,
            isReady: false,
            isPlaying: false,
            currentTimeSeconds: 0,
            playerError: "api_unavailable",
          });
        }
      });

    return () => {
      active = false;
      pendingSeekRef.current = null;
      if (playerVideoIdRef.current === videoId) {
        playerRef.current?.destroy();
        playerRef.current = null;
        playerVideoIdRef.current = null;
      }
    };
  }, [videoId]);

  useEffect(() => {
    if (!isPlaying || !videoId) {
      return;
    }

    const player = playerRef.current;
    if (!player || playerVideoIdRef.current !== videoId) {
      return;
    }

    let active = true;
    const updateCurrentTime = () => {
      if (!active || playerRef.current !== player) {
        return;
      }

      try {
        const currentTime = capturePlayerTime(player);
        setPlayerView((current) =>
          current.videoId === videoId
            ? { ...current, currentTimeSeconds: currentTime }
            : current,
        );
      } catch {
        setPlayerView((current) =>
          current.videoId === videoId
            ? {
                ...current,
                isReady: false,
                isPlaying: false,
                playerError: "api_unavailable",
              }
            : current,
        );
      }
    };

    updateCurrentTime();
    const intervalId = window.setInterval(
      updateCurrentTime,
      PLAYER_POLL_INTERVAL_MS,
    );

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [isPlaying, videoId]);

  const pauseAndCaptureTimestamp = useCallback((): number | null => {
    const player = playerRef.current;
    if (
      !videoId ||
      !isReady ||
      !player ||
      playerVideoIdRef.current !== videoId
    ) {
      return null;
    }

    try {
      const timestamp = captureTimestampOnPause(
        capturePlayerTime(player),
        durationSeconds,
      );
      player.pauseVideo();
      setPlayerView((current) =>
        current.videoId === videoId
          ? {
              ...current,
              isPlaying: false,
              currentTimeSeconds: timestamp,
            }
          : current,
      );
      return timestamp;
    } catch {
      setPlayerView((current) =>
        current.videoId === videoId
          ? {
              ...current,
              isReady: false,
              isPlaying: false,
              playerError: "api_unavailable",
            }
          : current,
      );
      return null;
    }
  }, [durationSeconds, isReady, videoId]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!videoId || !Number.isFinite(seconds) || seconds < 0 || playerError) {
        return;
      }

      const timestamp = captureTimestampOnPause(seconds, durationSeconds);
      const player = playerRef.current;
      if (
        !isReady ||
        !player ||
        playerVideoIdRef.current !== videoId
      ) {
        pendingSeekRef.current = timestamp;
        return;
      }

      try {
        player.seekTo(timestamp, true);
        setPlayerView((current) =>
          current.videoId === videoId
            ? { ...current, currentTimeSeconds: timestamp }
            : current,
        );
      } catch {
        setPlayerView((current) =>
          current.videoId === videoId
            ? {
                ...current,
                isReady: false,
                isPlaying: false,
                playerError: "api_unavailable",
              }
            : current,
        );
      }
    },
    [durationSeconds, isReady, playerError, videoId],
  );

  const play = useCallback(() => {
    const player = playerRef.current;
    if (
      !videoId ||
      !isReady ||
      playerError ||
      !player ||
      playerVideoIdRef.current !== videoId
    ) {
      return;
    }

    try {
      player.playVideo();
    } catch {
      setPlayerView((current) =>
        current.videoId === videoId
          ? {
              ...current,
              isReady: false,
              isPlaying: false,
              playerError: "api_unavailable",
            }
          : current,
      );
    }
  }, [isReady, playerError, videoId]);

  return {
    containerRef,
    isReady,
    isPlaying,
    currentTimeSeconds,
    activeNoteId,
    playerError,
    pauseAndCaptureTimestamp,
    seekTo,
    play,
  };
}
