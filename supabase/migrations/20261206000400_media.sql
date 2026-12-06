begin;
create table public.project_media (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  day_id uuid,
  original_name text not null check (char_length(original_name) between 1 and 200),
  original_mime text not null check (original_mime in ('image/jpeg','image/png','image/webp','image/heic','image/heif')),
  original_bytes integer not null check (original_bytes between 1 and 12582912),
  preview_bytes integer check (preview_bytes between 1 and 4194304),
  status text not null default 'pending' check (status in ('pending','ready','original_only')),
  captured_on date,
  caption text not null default '' check (char_length(caption) <= 500),
  position integer not null default 0 check (position between 0 and 10000),
  is_published boolean not null default false,
  is_cover boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id),
  check (not is_published or (status = 'ready' and preview_bytes is not null)),
  check (not is_cover or is_published)
);
create index project_media_gallery_idx on public.project_media(project_id, day_id, position, created_at);
create unique index project_media_one_cover_idx on public.project_media(project_id, day_id) where is_cover and day_id is not null;

alter table public.project_media enable row level security;
revoke all on public.project_media from public, anon, authenticated;
grant select on public.project_media to authenticated;
grant insert (id, project_id, day_id, original_name, original_mime, original_bytes) on public.project_media to authenticated;
grant update (day_id, preview_bytes, status, captured_on, caption, position, is_published, is_cover) on public.project_media to authenticated;
create policy media_project_admin on public.project_media to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values
  ('house-originals','house-originals',false,12582912,array['image/jpeg','image/png','image/webp','image/heic','image/heif']),
  ('house-previews','house-previews',false,4194304,array['image/webp']);

-- Object names consist exclusively of project and media UUIDs with a fixed suffix.
create policy house_original_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'house-originals' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/original'
      and m.status = 'pending' and public.is_project_admin(m.project_id)
  )
);
create policy house_original_select on storage.objects for select to authenticated using (
  bucket_id = 'house-originals' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/original'
      and public.is_project_admin(m.project_id)
  )
);
create policy house_preview_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.webp'
      and public.is_project_admin(m.project_id)
  )
);
create policy house_preview_select on storage.objects for select to authenticated using (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.webp'
      and public.is_project_admin(m.project_id)
  )
);
create policy house_preview_update on storage.objects for update to authenticated using (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.webp'
      and public.is_project_admin(m.project_id)
  )
) with check (
  bucket_id = 'house-previews' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/preview.webp'
      and public.is_project_admin(m.project_id)
  )
);

create view public.published_media with (security_invoker = true) as
select m.id, m.project_id, m.day_id, m.caption, m.is_cover, m.position, d.day_date
from public.project_media m
join public.journal_publications d on d.project_id = m.project_id and d.day_id = m.day_id
where m.status = 'ready' and m.is_published;
revoke all on public.published_media from public, anon, authenticated;
grant select on public.published_media to authenticated;

create function public.project_media_usage(p_project_id uuid)
returns bigint language sql stable set search_path = ''
as $$
  select coalesce(sum(original_bytes::bigint + coalesce(preview_bytes, 0)), 0)
  from public.project_media where project_id = p_project_id
$$;
revoke all on function public.project_media_usage(uuid) from public, anon, authenticated;
grant execute on function public.project_media_usage(uuid) to authenticated;

-- Stateless visitor responses always recheck both session and publication.
create function public.read_visitor_media(p_secret text, p_day_id uuid, p_media_id uuid, p_offset integer, p_limit integer)
returns table (id uuid, day_id uuid, caption text, is_cover boolean)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.day_id, m.caption, m.is_cover from public.resolve_visitor(p_secret) i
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
  select i.project_id::text || '/' || p_media_id::text || '/preview.webp'
  from public.resolve_visitor(p_secret) i
  where exists (select 1 from public.read_visitor_media(p_secret, null, p_media_id, 0, 1))
$$;

create function public.count_visitor_media(p_secret text)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.resolve_visitor(p_secret) i
  join public.project_media m on m.project_id = i.project_id
  join public.journal_publications d on d.project_id = m.project_id and d.day_id = m.day_id
  where i.scope = 'project' and m.status = 'ready' and m.is_published
$$;
revoke all on function public.read_visitor_media(text, uuid, uuid, integer, integer),
  public.resolve_visitor_preview(text, uuid), public.count_visitor_media(text) from public, anon, authenticated;
grant execute on function public.read_visitor_media(text, uuid, uuid, integer, integer),
  public.resolve_visitor_preview(text, uuid), public.count_visitor_media(text) to anon;

commit;
