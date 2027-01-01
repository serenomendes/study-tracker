import { normalizeTopicSlug } from "../../../domain/topics/topic-markers";
import TopicHubClient, {
  type TopicHubInitialResult,
} from "../../../components/workspace/topic-hub-client";

function requestOrigin(): string {
  const deploymentHost = process.env.VERCEL_URL?.trim();
  return deploymentHost
    ? `https://${deploymentHost}`
    : `http://127.0.0.1:${process.env.PORT ?? "3000"}`;
}

async function loadTopic(slug: string): Promise<TopicHubInitialResult> {
  try {
    const url = new URL(
      `/api/topics/${encodeURIComponent(slug)}`,
      requestOrigin(),
    );
    const response = await fetch(url.toString(), { cache: "no-store" });

    if (response.status === 400) {
      return { kind: "invalid" };
    }
    if (response.status === 404) {
      return { kind: "not_found" };
    }
    if (!response.ok) {
      return { kind: "error" };
    }

    return { kind: "ready", data: await response.json() };
  } catch {
    return { kind: "error" };
  }
}

export default async function TopicPage({
  params,
}: PageProps<"/topics/[slug]">) {
  const { slug } = await params;
  const normalizedSlug = normalizeTopicSlug(slug);

  if (!normalizedSlug) {
    return (
      <TopicHubClient
        slug=""
        initialResult={{ kind: "invalid" }}
      />
    );
  }

  return (
    <TopicHubClient
      key={normalizedSlug}
      slug={normalizedSlug}
      initialResult={await loadTopic(normalizedSlug)}
    />
  );
}
