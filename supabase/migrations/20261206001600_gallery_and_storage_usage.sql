begin;
create view public.guest_gallery with (security_invoker = true) as
select m.id, m.project_id, m.day_id, m.preview_mime, d.day_date
from public.approved_guest_media m
join public.journal_publications d on d.project_id = m.project_id and d.day_id = m.day_id;
revoke all on public.guest_gallery from public, anon, authenticated;
grant select on public.guest_gallery to authenticated;

create function public.visitor_guest_gallery(p_secret text, p_offset integer, p_limit integer)
returns table (id uuid, day_id uuid, preview_mime text)
language sql stable security definer set search_path = ''
as $$
  select m.id, c.day_id, m.preview_mime
  from public.resolve_visitor(p_secret) i
  join public.visitor_contributions c on c.project_id = i.project_id
  join public.guest_media m on m.project_id = c.project_id and m.contribution_id = c.id
  join public.journal_publications d on d.project_id = c.project_id and d.day_id = c.day_id
  where i.scope = 'project' and c.status = 'approved' and m.state = 'ready'
  order by d.day_date desc, m.created_at desc, m.id
  offset greatest(p_offset, 0) limit greatest(1, least(p_limit, 100))
$$;
create function public.count_visitor_guest_gallery(p_secret text)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::integer
  from public.resolve_visitor(p_secret) i
  join public.visitor_contributions c on c.project_id = i.project_id
  join public.guest_media m on m.project_id = c.project_id and m.contribution_id = c.id
  join public.journal_publications d on d.project_id = c.project_id and d.day_id = c.day_id
  where i.scope = 'project' and c.status = 'approved' and m.state = 'ready'
$$;
revoke all on function public.visitor_guest_gallery(text,integer,integer), public.count_visitor_guest_gallery(text)
  from public, anon, authenticated;
grant execute on function public.visitor_guest_gallery(text,integer,integer), public.count_visitor_guest_gallery(text) to anon;

create or replace function public.project_media_usage(p_project_id uuid)
returns bigint language sql stable security definer set search_path = ''
as $$
  select case when public.is_project_admin(p_project_id) then
    (select coalesce(sum(original_bytes::bigint + coalesce(preview_bytes, 0)), 0) from public.project_media where project_id = p_project_id) +
    (select coalesce(sum(original_bytes::bigint + coalesce(preview_bytes, 0)), 0) from public.guest_media where project_id = p_project_id) +
    (select coalesce(sum(bytes::bigint), 0) from public.project_documents where project_id = p_project_id)
    else 0 end
$$;
revoke all on function public.project_media_usage(uuid) from public, anon, authenticated;
grant execute on function public.project_media_usage(uuid) to authenticated;
commit;
