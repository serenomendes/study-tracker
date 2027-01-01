"use client";

import Link from "next/link";
import { extractTopicMarkers } from "../../domain/topics/topic-markers";
import styles from "./workspace-shell.module.css";

type Props = {
  contentMarkdown: string;
};

export default function TopicMarkerLinks({ contentMarkdown }: Props) {
  const markers = extractTopicMarkers(contentMarkdown);
  if (markers.length === 0) {
    return null;
  }

  return (
    <ul className={styles.topicMarkerList} aria-label="Marcadores da nota">
      {markers.map((marker) => (
        <li key={`${marker.kind}:${marker.slug}`}>
          <Link
            className={styles.topicMarkerLink}
            href={`/topics/${encodeURIComponent(marker.slug)}`}
          >
            {marker.kind === "topic" ? "#" : "@"}
            {marker.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
