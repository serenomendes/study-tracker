const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export function parseYouTubePlaylistId(input: string): string {
  const value = input.trim();
  if (!value) {
    throw new Error("A playlist URL or ID is required.");
  }

  if (PLAYLIST_ID_PATTERN.test(value)) {
    return value;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid YouTube playlist URL or ID.");
  }

  const hostname = url.hostname.toLowerCase();
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    (hostname !== "youtube.com" && !hostname.endsWith(".youtube.com"))
  ) {
    throw new Error("The URL must use a YouTube domain.");
  }

  const playlistId = url.searchParams.get("list")?.trim();
  if (!playlistId || !PLAYLIST_ID_PATTERN.test(playlistId)) {
    throw new Error("The YouTube URL must contain a valid list parameter.");
  }

  return playlistId;
}
