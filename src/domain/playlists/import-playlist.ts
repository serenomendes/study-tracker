export type PlaylistVideo = {
  videoId: string | null;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number;
  position: number;
};

export type LessonInput = {
  youtubeVideoId: string;
  title: string;
  position: number;
  durationSeconds: number;
};

export function mapPlaylistItemsToLessons(
  items: PlaylistVideo[],
): LessonInput[] {
  return items
    .filter(
      (item): item is PlaylistVideo & { videoId: string } => {
        const title = item.title.trim().toLowerCase();
        return (
          item.videoId !== null &&
          title !== "private video" &&
          title !== "deleted video"
        );
      },
    )
    .map((item) => ({
      youtubeVideoId: item.videoId,
      title: item.title,
      position: item.position,
      durationSeconds:
        Number.isFinite(item.durationSeconds) && item.durationSeconds >= 0
          ? Math.floor(item.durationSeconds)
          : 0,
    }));
}
