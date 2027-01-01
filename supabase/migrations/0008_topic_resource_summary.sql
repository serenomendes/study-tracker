-- Add short summaries to article links without changing the existing F4 schema migration.
begin;

alter table public.topic_resources
  add column if not exists summary text null;

alter table public.topic_resources
  drop constraint if exists topic_resources_shape_check;

alter table public.topic_resources
  add constraint topic_resources_shape_check check (
    (
      kind = 'article_link'
      and url is not null
      and url_normalized is not null
      and url ~* '^https?://'
      and url_normalized ~* '^https?://'
      and content_markdown is null
      and (summary is null or char_length(trim(summary)) > 0)
    )
    or
    (
      kind = 'text_block'
      and url is null
      and url_normalized is null
      and summary is null
      and content_markdown is not null
      and char_length(trim(content_markdown)) > 0
    )
  );

commit;
