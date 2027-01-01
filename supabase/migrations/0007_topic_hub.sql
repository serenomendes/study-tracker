-- Forward-only F4 migration: deterministic topic hub and server-only resources.
begin;

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (char_length(trim(slug)) > 0),
  label text not null check (char_length(trim(label)) > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.note_topics (
  note_id uuid not null references public.lesson_notes(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  marker_kind text not null check (marker_kind in ('topic', 'mention')),
  created_at timestamptz not null default now(),
  primary key (note_id, topic_id, marker_kind)
);

create index if not exists idx_note_topics_topic_note
  on public.note_topics (topic_id, note_id);

create index if not exists idx_note_topics_note_topic
  on public.note_topics (note_id, topic_id);

create table if not exists public.topic_resources (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id) on delete cascade,
  kind text not null check (kind in ('article_link', 'text_block')),
  title text not null check (char_length(trim(title)) > 0),
  url text null,
  url_normalized text null,
  content_markdown text null,
  created_at timestamptz not null default now(),
  constraint topic_resources_shape_check check (
    (
      kind = 'article_link'
      and url is not null
      and url_normalized is not null
      and url ~* '^https?://'
      and url_normalized ~* '^https?://'
      and content_markdown is null
    )
    or
    (
      kind = 'text_block'
      and url is null
      and url_normalized is null
      and content_markdown is not null
      and char_length(trim(content_markdown)) > 0
    )
  )
);

create index if not exists idx_topic_resources_topic_created
  on public.topic_resources (topic_id, created_at desc);

create unique index if not exists idx_topic_resources_article_url_unique
  on public.topic_resources (topic_id, url_normalized)
  where kind = 'article_link';

alter table public.topics enable row level security;
alter table public.note_topics enable row level security;
alter table public.topic_resources enable row level security;

revoke all on table public.topics from public, anon, authenticated;
revoke all on table public.note_topics from public, anon, authenticated;
revoke all on table public.topic_resources from public, anon, authenticated;

grant usage on schema public to service_role;
grant select on table public.topics to service_role;
grant select on table public.note_topics to service_role;
grant select, insert on table public.topic_resources to service_role;

commit;
