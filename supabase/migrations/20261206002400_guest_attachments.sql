begin;
alter table public.guest_media drop constraint guest_media_original_mime_check;
alter table public.guest_media add constraint guest_media_original_mime_check check
  (original_mime in ('image/jpeg','image/png','image/webp','image/heic','image/heif',
     'video/mp4','video/quicktime','application/pdf','audio/mp4','audio/webm','audio/ogg','audio/mpeg'));
update storage.buckets set allowed_mime_types = allowed_mime_types || array['application/pdf','audio/mp4','audio/webm','audio/ogg','audio/mpeg']
  where id = 'house-guest-originals';

create or replace function public.reserve_guest_media(p_secret text, p_id uuid, p_batch uuid, p_name text, p_mime text, p_bytes integer)
returns table (project_id uuid, state text, may_sign boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  i public.visitor_invites;
  m public.guest_media;
  owner bytea := sha256(convert_to(p_secret, 'UTF8'));
begin
  if p_id is null or p_batch is null or char_length(btrim(coalesce(p_name, ''))) not between 1 and 200
    or p_mime is null or p_mime not in ('image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','application/pdf','audio/mp4','audio/webm','audio/ogg','audio/mpeg')
    or p_bytes is null or p_bytes < 1 or p_bytes > (case when p_mime like 'video/%' then 41943040 else 12582912 end)
  then return; end if;
  select a.* into i from public.visitor_invites a where a.id = (select id from public.resolve_visitor(p_secret)) for update;
  if not found or not exists (select 1 from public.resolve_visitor(p_secret)) then return; end if;
  perform 1 from public.projects p where p.id = i.project_id for update;

  select o.* into m from public.guest_media o where o.id = p_id;
  if found then
    if m.owner_hash = owner and m.invite_id = i.id and m.batch_id = p_batch
      and m.contribution_id is null and m.expires_at > now() and m.state in ('reserved','ready','original_only')
      and m.original_mime = p_mime and m.original_bytes = p_bytes then
      return query select m.project_id, m.state, m.created_at + interval '45 minutes' > now();
    end if;
    return;
  end if;
  if exists (select 1 from public.visitor_contributions c where c.id = p_batch) then return; end if;
  if (select count(*) from public.guest_media o where o.invite_id = i.id and o.created_at > now() - interval '24 hours') >= 40
    or (select count(*) from public.guest_media o where o.invite_id = i.id and o.batch_id = p_batch) >= 10
    or (select coalesce(sum(o.original_bytes),0) from public.guest_media o where o.invite_id = i.id and o.batch_id = p_batch) + p_bytes > 125829120
  then return; end if;
  insert into public.guest_media(id, project_id, invite_id, owner_hash, batch_id, original_name, original_mime, original_bytes)
    values (p_id, i.project_id, i.id, owner, p_batch, btrim(p_name), p_mime, p_bytes)
    on conflict (id) do nothing;
  if found then return query select i.project_id, 'reserved'::text, true; end if;
end;
$$;

create or replace view public.archive_source_catalog as
select m.project_id, 'photo'::text as source_kind, m.id as source_id, m.original_name, m.original_mime,
  m.original_bytes, d.day_date, d.title as day_title,
  case when exists (select 1 from public.defect_photos f where f.project_id = m.project_id and f.photo_id = m.id)
    then 'defect' else 'day' end as context,
  m.status in ('ready','original_only') as eligible, m.preview_bytes is not null as has_preview
from public.project_media m left join public.journal_days d on d.project_id = m.project_id and d.id = m.day_id
union all
select m.project_id, 'guest', m.id, m.original_name, m.original_mime, m.original_bytes,
  coalesce(d.day_date, c.contribution_date), d.title, 'day',
  coalesce(c.status = 'approved', false) and (m.state = 'ready' or
    (m.state = 'original_only' and (m.original_mime = 'application/pdf' or m.original_mime like 'audio/%'))),
  m.preview_bytes is not null
from public.guest_media m
left join public.visitor_contributions c on c.project_id = m.project_id and c.id = m.contribution_id
left join public.journal_days d on d.project_id = c.project_id and d.id = c.day_id
union all
select m.project_id, 'document', m.id, m.original_name, m.mime, m.bytes, coalesce(j.day_date, n.meeting_date), j.title,
  case when m.meeting_id is not null then 'meeting' when m.position_id is not null then 'invoice' else 'day' end,
  m.state = 'ready', false
from public.project_documents m
left join public.budget_positions b on b.project_id = m.project_id and b.id = m.position_id
left join public.journal_days j on j.project_id = b.project_id and j.id = b.day_id
left join public.meetings n on n.project_id = m.project_id and n.id = m.meeting_id;
commit;
