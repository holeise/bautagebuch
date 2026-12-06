begin;
alter table public.guest_media add column annotations jsonb not null default '[]'::jsonb,
  add constraint guest_media_annotations_limit check (case when jsonb_typeof(annotations) = 'array'
    then jsonb_array_length(annotations) <= 40 and octet_length(annotations::text) <= 150000 else false end);
grant select (annotations) on public.guest_media to authenticated;

create function public.save_guest_annotations(p_project uuid,p_asset uuid,p_annotations jsonb,p_confirm boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) or p_confirm is distinct from true or p_annotations is null then return false; end if;
  update public.guest_media set annotations = p_annotations where project_id = p_project and id = p_asset and contribution_id is not null
    and state = 'ready' and preview_mime = 'image/webp';
  return found;
end;
$$;

create function public.read_guest_annotations(p_secret text,p_ids uuid[])
returns table (id uuid, annotations jsonb)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.annotations from public.resolve_visitor(p_secret) session
  join public.approved_guest_media a on a.project_id = session.project_id
  join public.guest_media m on m.project_id = a.project_id and m.id = a.id
  join public.journal_publications j on j.project_id = a.project_id and j.day_id = a.day_id
  where cardinality(p_ids) <= 100 and m.id = any(p_ids) and m.preview_mime = 'image/webp'
    and (session.scope = 'project' or (session.scope = 'day' and session.day_id = a.day_id))
$$;
revoke all on function public.save_guest_annotations(uuid,uuid,jsonb,boolean),public.read_guest_annotations(text,uuid[]) from public, anon, authenticated;
grant execute on function public.save_guest_annotations(uuid,uuid,jsonb,boolean) to authenticated;
grant execute on function public.read_guest_annotations(text,uuid[]) to anon;
commit;
