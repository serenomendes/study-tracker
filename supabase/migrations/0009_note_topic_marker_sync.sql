-- Atomically replace the note-topic links for one note from parsed markers.
begin;

grant usage on schema public to service_role;

create or replace function public.sync_note_topic_markers(
  p_note_id uuid,
  p_markers jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  perform 1
  from public.lesson_notes
  where id = p_note_id
  for update;

  if not found then
    raise exception 'Lesson note does not exist.';
  end if;

  if p_markers is null or jsonb_typeof(p_markers) <> 'array' then
    raise exception 'Topic markers must be a JSON array.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_markers) as marker(value)
    where jsonb_typeof(marker.value) <> 'object'
      or coalesce(marker.value->>'marker_kind', '') not in ('topic', 'mention')
      or nullif(trim(marker.value->>'label'), '') is null
      or nullif(trim(marker.value->>'slug'), '') is null
  ) then
    raise exception 'Topic markers contain invalid values.';
  end if;

  with parsed_markers as (
    select
      marker.value->>'marker_kind' as marker_kind,
      marker.value->>'label' as label,
      marker.value->>'slug' as slug,
      marker.ordinality
    from jsonb_array_elements(p_markers) with ordinality as marker(value, ordinality)
  )
  insert into public.topics (slug, label)
  select distinct on (parsed.slug) parsed.slug, parsed.label
  from parsed_markers as parsed
  order by parsed.slug, parsed.ordinality
  on conflict (slug) do nothing;

  delete from public.note_topics
  where note_id = p_note_id;

  with parsed_markers as (
    select
      marker.value->>'marker_kind' as marker_kind,
      marker.value->>'slug' as slug
    from jsonb_array_elements(p_markers) as marker(value)
  )
  insert into public.note_topics (note_id, topic_id, marker_kind)
  select distinct p_note_id, topic.id, parsed.marker_kind
  from parsed_markers as parsed
  join public.topics as topic on topic.slug = parsed.slug
  on conflict (note_id, topic_id, marker_kind) do nothing;
end;
$$;

revoke all on function public.sync_note_topic_markers(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.sync_note_topic_markers(uuid, jsonb)
  to service_role;

commit;
