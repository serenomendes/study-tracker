-- Forward-only F3 migration: queue activity ordering and workspace time goal.
begin;

alter table public.lessons
  add column if not exists updated_at timestamptz null;

update public.lessons
set updated_at = created_at
where updated_at is null;

alter table public.lessons
  alter column updated_at set default now(),
  alter column updated_at set not null;

create or replace function public.touch_lessons_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists lessons_updated_at on public.lessons;
create trigger lessons_updated_at
before update on public.lessons
for each row
execute function public.touch_lessons_updated_at();

create table if not exists public.weekly_study_goals (
  id smallint primary key default 1 check (id = 1),
  daily_target_minutes integer not null check (daily_target_minutes > 0),
  weekly_target_minutes integer not null check (weekly_target_minutes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.weekly_study_goals enable row level security;

revoke all on table public.weekly_study_goals from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update on table public.weekly_study_goals to service_role;

commit;
