begin;
alter table public.project_media drop constraint project_media_original_mime_check,
  drop constraint project_media_original_bytes_check, drop constraint project_media_preview_bytes_check;
alter table public.project_media add constraint project_media_original_mime_check
  check (original_mime in ('image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime')),
  add constraint project_media_original_bytes_check check (original_bytes between 1 and
    (case when original_mime like 'video/%' then 50331648 else 12582912 end)),
  add constraint project_media_preview_bytes_check check (preview_bytes between 1 and
    (case when original_mime like 'video/%' then 12582912 else 4194304 end)),
  add constraint project_media_video_not_cover check (not is_cover or original_mime not like 'video/%');

update storage.buckets set file_size_limit = 50331648,
  allowed_mime_types = array_append(array_append(allowed_mime_types,'video/mp4'),'video/quicktime')
  where id = 'house-originals';
update storage.buckets set file_size_limit = 12582912, allowed_mime_types = array_append(allowed_mime_types,'video/mp4')
  where id = 'house-previews';

create function public.project_preview_mime(p_original text) returns text
language sql immutable set search_path = '' as $$
  select case when p_original like 'video/%' then 'video/mp4' else 'image/webp' end
$$;

create policy house_video_preview_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.mp4'
      and m.original_mime like 'video/%' and public.is_project_admin(m.project_id)
  )
);
create policy house_video_preview_read on storage.objects for select to authenticated using (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.mp4'
      and m.original_mime like 'video/%' and public.is_project_admin(m.project_id)
  )
);
create policy house_video_preview_update on storage.objects for update to authenticated using (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.mp4'
      and m.original_mime like 'video/%' and public.is_project_admin(m.project_id)
  )
) with check (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.mp4'
      and m.original_mime like 'video/%' and public.is_project_admin(m.project_id)
  )
);

drop function public.resolve_visitor_preview(text, uuid);
drop function public.read_visitor_media(text, uuid, uuid, integer, integer);
create function public.read_visitor_media(p_secret text, p_day_id uuid, p_media_id uuid, p_offset integer, p_limit integer)
returns table (id uuid, day_id uuid, caption text, is_cover boolean, preview_mime text)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.day_id, m.caption, m.is_cover, public.project_preview_mime(m.original_mime) from public.resolve_visitor(p_secret) i
  join public.project_media m on m.project_id = i.project_id
  join public.journal_publications d on d.project_id = m.project_id and d.day_id = m.day_id
  where (i.scope = 'project' or (i.scope = 'day' and i.day_id = m.day_id))
    and m.status = 'ready' and m.is_published
    and (p_day_id is null or m.day_id = p_day_id)
    and (p_media_id is null or m.id = p_media_id)
  order by case when p_day_id is null then d.day_date end desc, m.is_cover desc, m.position, m.created_at desc, m.id
  offset greatest(p_offset, 0) limit greatest(1, least(p_limit, 100))
$$;

create function public.resolve_visitor_preview(p_secret text, p_media_id uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select i.project_id::text || '/' || p_media_id::text || case when m.preview_mime = 'video/mp4' then '/preview.mp4' else '/preview.webp' end
  from public.resolve_visitor(p_secret) i
  cross join lateral public.read_visitor_media(p_secret, null, p_media_id, 0, 1) m
$$;


revoke all on function public.read_visitor_media(text,uuid,uuid,integer,integer), public.resolve_visitor_preview(text,uuid) from public, anon, authenticated;
grant execute on function public.read_visitor_media(text,uuid,uuid,integer,integer), public.resolve_visitor_preview(text,uuid) to anon;

create or replace view public.published_media with (security_invoker = true) as
select m.id, m.project_id, m.day_id, m.caption, m.is_cover, m.position, d.day_date, m.annotations, public.project_preview_mime(m.original_mime) as preview_mime
from public.project_media m
join public.journal_publications d on d.project_id = m.project_id and d.day_id = m.day_id
where m.status = 'ready' and m.is_published;
create or replace view public.web_live_media as
select p.project_id, p.id, p.day_id, p.caption, m.is_cover, m.position, j.day_date, 'photo'::text as kind, public.project_preview_mime(m.original_mime) as preview_mime
  from public.web_photos p join public.web_live_days j on j.project_id = p.project_id and j.day_id = p.day_id
  join public.project_media m on m.project_id = p.project_id and m.id = p.id and m.day_id = p.day_id
  where m.is_published and m.status = 'ready'
union all
select g.project_id,g.id,g.day_id,'',false,0,j.day_date,'guest',m.preview_mime
  from public.web_guest_media g join public.web_live_days j on j.project_id = g.project_id and j.day_id = g.day_id
  join public.approved_guest_media m on m.project_id = g.project_id and m.id = g.id and m.day_id = g.day_id;

create or replace function public.ensure_inline_media_is_shared() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  block jsonb;
  asset uuid;
begin
  for block in select value from jsonb_array_elements(new.blocks) where value->>'kind' in ('image', 'gallery', 'video')
  loop
    if jsonb_array_length(block->'mediaIds') < 1 then
      raise exception using errcode = '22023', message = 'Inline media must be selected';
    end if;
    for asset in select value::uuid from jsonb_array_elements_text(block->'mediaIds')
    loop
      if not (
        (exists (
          select 1 from public.project_media m where m.project_id = new.project_id and m.day_id = new.day_id
            and m.id = asset and m.status = 'ready' and m.is_published
            and (m.original_mime like 'video/%') = (block->>'kind' = 'video')
        )) or exists (
          select 1 from public.guest_media m join public.visitor_contributions c
            on c.project_id = m.project_id and c.id = m.contribution_id
          where m.project_id = new.project_id and c.day_id = new.day_id and m.id = asset
            and c.status = 'approved' and m.state = 'ready'
            and m.preview_mime = case when block->>'kind' = 'video' then 'video/mp4' else 'image/webp' end
        )
      ) then
        raise exception using errcode = '22023', message = 'Inline media must be approved and belong to this day';
      end if;
    end loop;
  end loop;
  return new;
end;
$$;

commit;
