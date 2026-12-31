-- Migration inicial: schema base do Study Tracker (ENEM / Concursos)

-- Playlists / cursos importados do YouTube
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  youtube_playlist_id text unique not null,
  title text not null,
  created_at timestamptz not null default now()
);

-- Aulas (vídeos) pertencentes a cada playlist
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  youtube_video_id text not null,
  title text not null,
  position integer not null check (position >= 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (playlist_id, youtube_video_id)
);

create index if not exists idx_lessons_playlist_position
  on public.lessons (playlist_id, position);

-- Sessões de estudo (teoria vs. prática/exercícios)
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references public.lessons(id) on delete set null,
  session_type text not null check (session_type in ('theory', 'practice')),
  duration_seconds integer not null check (duration_seconds >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_study_sessions_lesson_id
  on public.study_sessions (lesson_id);

-- RLS habilitado por padrão (segurança: apenas backend com Secret Key acessa até adicionarmos Auth)
alter table public.playlists enable row level security;
alter table public.lessons enable row level security;
alter table public.study_sessions enable row level security;