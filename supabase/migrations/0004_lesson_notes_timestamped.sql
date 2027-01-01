-- Migration 0004 (forward-only): lesson_notes 1:N with optional timestamp_seconds
-- Scope: server-only access via service_role; anon/authenticated/public explicitly revoked.

begin;

create table if not exists public.lesson_notes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  timestamp_seconds integer null check (timestamp_seconds is null or timestamp_seconds >= 0),
  content_md text not null check (char_length(trim(content_md)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lesson_notes_lesson_timeline
  on public.lesson_notes (
    lesson_id,
    timestamp_seconds asc nulls last,
    created_at asc
  );

create or replace function public.set_lesson_notes_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_lesson_notes_updated_at on public.lesson_notes;

create trigger trg_lesson_notes_updated_at
before update on public.lesson_notes
for each row
execute function public.set_lesson_notes_updated_at();

alter table public.lesson_notes enable row level security;

-- Lock down client-side roles explicitly
revoke all on table public.lesson_notes from public;
revoke all on table public.lesson_notes from anon;
revoke all on table public.lesson_notes from authenticated;

-- Least-privilege grants for server-only API handlers
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.lesson_notes to service_role;

commit;