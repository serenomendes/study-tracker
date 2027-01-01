import "server-only";

import { connection } from "next/server";
import { createTopicHubHandlers } from "../handlers";
import { createTopicHubRepository } from "../../../../../infra/supabase/topic-hub-repository";
import { createServerSupabaseClient } from "../../../../../infra/supabase/server-client";

const handlers = createTopicHubHandlers(() =>
  createTopicHubRepository(createServerSupabaseClient()),
);

export async function POST(
  request: Request,
  context: RouteContext<"/api/topics/[slug]/resources">,
): Promise<Response> {
  await connection();
  const { slug } = await context.params;
  return handlers.createResource(slug, request);
}
