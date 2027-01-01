-- Forward-only F1 migration: lesson progress and study session timestamps.
begin;

alter table public.lessons
  add column if not exists progress_status text not null default 'pending'
    check (progress_status in ('pending', 'in_progress', 'completed')),
  add column if not exists last_position_seconds integer not null default 0
    check (last_position_seconds >= 0),
  add column if not exists completed_at timestamptz null,
  add column if not exists last_reviewed_at timestamptz null;

update public.lessons
set
  progress_status = 'completed',
  completed_at = coalesce(completed_at, created_at)
where completed = true
  and progress_status = 'pending';

alter table public.study_sessions
  alter column session_type set default 'theory',
  add column if not exists started_at timestamptz null,
  add column if not exists ended_at timestamptz null;

update public.study_sessions
set started_at = created_at
where started_at is null;

alter table public.study_sessions
  alter column started_at set default now(),
  alter column started_at set not null;

alter table public.study_sessions enable row level security;

revoke all on table public.study_sessions from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, update on table public.lessons to service_role;
grant select, insert on table public.study_sessions to service_role;

commit;
