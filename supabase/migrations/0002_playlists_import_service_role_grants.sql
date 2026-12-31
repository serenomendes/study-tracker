begin;

revoke all on table public.playlists from public, anon, authenticated;
revoke all on table public.lessons from public, anon, authenticated;

grant usage on schema public to service_role;
grant select, insert, delete on table public.playlists to service_role;
grant insert on table public.lessons to service_role;

commit;
