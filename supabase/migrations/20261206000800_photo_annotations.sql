begin;
alter table public.project_media add column annotations jsonb not null default '[]'::jsonb;
alter table public.project_media add constraint project_media_annotations_limit
  check (case when jsonb_typeof(annotations) = 'array'
    then jsonb_array_length(annotations) <= 40 and octet_length(annotations::text) <= 150000 else false end);
grant update (annotations) on public.project_media to authenticated;

create or replace view public.published_media with (security_invoker = true) as
select m.id, m.project_id, m.day_id, m.caption, m.is_cover, m.position, d.day_date, m.annotations
from public.project_media m
join public.journal_publications d on d.project_id = m.project_id and d.day_id = m.day_id
where m.status = 'ready' and m.is_published;

create function public.read_visitor_photo_annotations(p_secret text, p_ids uuid[])
returns table (id uuid, annotations jsonb)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.annotations from public.resolve_visitor(p_secret) i
  join public.project_media m on m.project_id = i.project_id
  join public.journal_publications d on d.project_id = m.project_id and d.day_id = m.day_id
  where cardinality(p_ids) <= 100 and m.id = any(p_ids) and m.is_published and m.status = 'ready'
    and (i.scope = 'project' or (i.scope = 'day' and i.day_id = m.day_id))
$$;
revoke all on function public.read_visitor_photo_annotations(text,uuid[]) from public, anon, authenticated;
grant execute on function public.read_visitor_photo_annotations(text,uuid[]) to anon;
commit;
