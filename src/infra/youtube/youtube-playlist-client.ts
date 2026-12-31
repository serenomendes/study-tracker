import "server-only";

import type { PlaylistVideo } from "../../domain/playlists/import-playlist";

type YouTubeResponse = Record<string, unknown>;

export type YouTubePlaylist = {
  youtubePlaylistId: string;
  title: string;
  channelTitle: string | null;
  thumbnailUrl: string | null;
};

export class YouTubeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: string,
  ) {
    super(message);
    this.name = "YouTubeApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function getThumbnailUrl(value: unknown): string | null {
  if (!isRecord(value)) {
    return null;
  }

  for (const size of ["high", "medium", "default"]) {
    const thumbnail = value[size];
    if (isRecord(thumbnail) && typeof thumbnail.url === "string") {
      return thumbnail.url;
    }
  }

  return null;
}

function getApiErrorReason(body: unknown): string | undefined {
  if (!isRecord(body) || !isRecord(body.error)) {
    return undefined;
  }

  const errors = body.error.errors;
  if (!Array.isArray(errors) || !isRecord(errors[0])) {
    return undefined;
  }

  return getString(errors[0].reason) ?? undefined;
}

function parseDurationSeconds(value: unknown): number {
  if (typeof value !== "string") {
    return 0;
  }

  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
  if (!match || !match[1] && !match[2] && !match[3]) {
    return 0;
  }

  return (
    Number(match[1] ?? 0) * 3600 +
    Number(match[2] ?? 0) * 60 +
    Number(match[3] ?? 0)
  );
}

async function getJson(
  url: URL,
  fetchImpl: typeof fetch,
): Promise<YouTubeResponse> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    const timedOut =
      isRecord(error) &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    throw new YouTubeApiError(
      timedOut ? "The YouTube API request timed out." : "The YouTube API is unavailable.",
      timedOut ? 504 : 502,
      timedOut ? "timeout" : "networkError",
    );
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const reason = getApiErrorReason(body);
    throw new YouTubeApiError(
      "The YouTube API request failed.",
      response.status,
      reason,
    );
  }

  if (!isRecord(body)) {
    throw new YouTubeApiError("The YouTube API returned an invalid response.", 502);
  }

  return body;
}

function createApiUrl(
  endpoint: string,
  apiKey: string,
  params: Record<string, string>,
): URL {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  url.searchParams.set("key", apiKey);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, value);
  }
  return url;
}

export function createYouTubePlaylistClient({
  apiKey,
  fetchImpl = fetch,
}: {
  apiKey: string;
  fetchImpl?: typeof fetch;
}) {
  return {
    async getPlaylist(
      playlistId: string,
    ): Promise<YouTubePlaylist | null> {
      const body = await getJson(
        createApiUrl("playlists", apiKey, {
          part: "snippet",
          id: playlistId,
          maxResults: "1",
        }),
        fetchImpl,
      );

      if (!Array.isArray(body.items) || !isRecord(body.items[0])) {
        return null;
      }

      const playlist = body.items[0];
      if (!isRecord(playlist.snippet)) {
        return null;
      }

      return {
        youtubePlaylistId: playlistId,
        title: getString(playlist.snippet.title) ?? "Untitled playlist",
        channelTitle: getString(playlist.snippet.channelTitle),
        thumbnailUrl: getThumbnailUrl(playlist.snippet.thumbnails),
      };
    },

    async listPlaylistItems(playlistId: string): Promise<PlaylistVideo[]> {
      const allItems: PlaylistVideo[] = [];
      let pageToken: string | undefined;

      do {
        const params: Record<string, string> = {
          part: "snippet,contentDetails",
          playlistId,
          maxResults: "50",
        };
        if (pageToken) {
          params.pageToken = pageToken;
        }

        const body = await getJson(
          createApiUrl("playlistItems", apiKey, params),
          fetchImpl,
        );
        if (!Array.isArray(body.items)) {
          throw new YouTubeApiError(
            "The YouTube API returned an invalid playlist page.",
            502,
          );
        }

        for (const item of body.items) {
          if (!isRecord(item) || !isRecord(item.snippet)) {
            continue;
          }

          const snippet = item.snippet;
          const contentDetails = isRecord(item.contentDetails)
            ? item.contentDetails
            : null;
          const resourceId = isRecord(snippet.resourceId)
            ? snippet.resourceId
            : null;
          const videoId =
            getString(contentDetails?.videoId) ??
            getString(resourceId?.videoId);
          const position =
            typeof snippet.position === "number" &&
            Number.isInteger(snippet.position) &&
            snippet.position >= 0
              ? snippet.position
              : allItems.length;

          allItems.push({
            videoId,
            title: getString(snippet.title) ?? "",
            thumbnailUrl: getThumbnailUrl(snippet.thumbnails),
            durationSeconds: 0,
            position,
          });
        }

        pageToken = getString(body.nextPageToken) ?? undefined;
      } while (pageToken);

      return allItems;
    },

    async getVideoDurations(
      videoIds: string[],
    ): Promise<Map<string, number>> {
      const durations = new Map<string, number>();

      for (let offset = 0; offset < videoIds.length; offset += 50) {
        const ids = videoIds.slice(offset, offset + 50);
        const body = await getJson(
          createApiUrl("videos", apiKey, {
            part: "contentDetails",
            id: ids.join(","),
            maxResults: String(ids.length),
          }),
          fetchImpl,
        );

        if (!Array.isArray(body.items)) {
          throw new YouTubeApiError(
            "The YouTube API returned invalid video details.",
            502,
          );
        }

        for (const item of body.items) {
          if (!isRecord(item) || typeof item.id !== "string") {
            continue;
          }
          const contentDetails = isRecord(item.contentDetails)
            ? item.contentDetails
            : null;
          durations.set(
            item.id,
            parseDurationSeconds(contentDetails?.duration),
          );
        }
      }

      return durations;
    },
  };
}
