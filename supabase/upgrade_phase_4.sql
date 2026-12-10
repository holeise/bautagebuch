-- Casa del Holei: einmaliges Upgrade für vorhandene Installationen auf Migration 025.

-- 20261206002600_casa_shared_access.sql
begin;

update public.project_public_settings s set name = 'Casa del Holei'
from public.projects p where p.id = s.project_id and p.slug = 'unser-hausbau';
update public.web_publication w set confirmed_dashboard =
  jsonb_set(w.confirmed_dashboard, '{name}', '"Casa del Holei"')
from public.projects p where p.id = w.project_id and p.slug = 'unser-hausbau'
  and jsonb_typeof(w.confirmed_dashboard) = 'object';

alter table public.visitor_invites add column shared_seed uuid,
  add constraint visitor_shared_scope check (shared_seed is null
    or (scope = 'project' and day_id is null and expires_at is null));
create unique index visitor_shared_per_project on public.visitor_invites(project_id)
  where shared_seed is not null;

create function public.read_shared_invite(p_project uuid)
returns table(id uuid, seed uuid, revoked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.shared_seed, i.revoked_at from public.visitor_invites i
  where i.project_id = p_project and i.shared_seed is not null
    and public.is_project_admin(p_project)
$$;

create function public.manage_shared_invite(p_project uuid, p_operation text, p_seed uuid, p_hash bytea)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_project_admin(p_project) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('shared-visitor:' || p_project::text, 0));
  if p_operation = 'revoke' then
    update public.visitor_invites set revoked_at = now()
      where project_id = p_project and shared_seed is not null and revoked_at is null;
    return found;
  end if;
  if p_seed is null or p_hash is null or octet_length(p_hash) <> 32 then return false; end if;
  if p_operation = 'create' then
    insert into public.visitor_invites(project_id, label, scope, token_hash, shared_seed)
      values (p_project, 'Gemeinsamer Besucherlink', 'project', p_hash, p_seed)
      on conflict (project_id) where shared_seed is not null do nothing;
    return found;
  end if;
  if p_operation = 'renew' then
    update public.visitor_invites set token_hash = p_hash, shared_seed = p_seed, revoked_at = null
      where project_id = p_project and shared_seed is not null;
    return found;
  end if;
  return false;
end;
$$;

-- Individual invitation administration cannot modify the shared link.
alter policy visitor_invite_admin_update on public.visitor_invites
  using (shared_seed is null and public.is_project_admin(project_id))
  with check (shared_seed is null and public.is_project_admin(project_id));

create function public.visitor_is_shared(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.resolve_visitor(p_secret) i where i.shared_seed is not null)
$$;

alter table public.visitor_contributions add column show_author boolean not null default false;

create function public.set_shared_contribution_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.visitor_invites i where i.id = new.invite_id and i.shared_seed is not null) then
    if btrim(new.author_name, E' \t\r\n') = '' or btrim(new.message, E' \t\r\n') = '' then
      raise exception using errcode = '22023', message = 'A name and comment are required';
    end if;
    new.show_author := true;
  end if;
  return new;
end;
$$;
create trigger shared_contribution_author before insert on public.visitor_contributions
  for each row execute function public.set_shared_contribution_author();

create function public.read_day_contributions(p_secret text, p_day uuid)
returns table(id uuid, message text, author_name text, contribution_date date, assets jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.message, case when c.show_author then c.author_name end, c.contribution_date,
    coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'preview_mime', m.preview_mime) order by m.created_at, m.id)
      from public.guest_media m where m.project_id = c.project_id and m.contribution_id = c.id and m.state = 'ready'), '[]'::jsonb)
  from public.resolve_visitor(p_secret) i
  join public.visitor_contributions c on c.project_id = i.project_id
  join public.journal_publications d on d.project_id = c.project_id and d.day_id = c.day_id
  where c.status = 'approved' and c.day_id = p_day
    and (i.scope = 'project' or (i.scope = 'day' and i.day_id = p_day))
  order by c.created_at desc, c.id limit 100
$$;

revoke all on function public.read_shared_invite(uuid), public.manage_shared_invite(uuid,text,uuid,bytea),
  public.visitor_is_shared(text), public.set_shared_contribution_author(), public.read_day_contributions(text,uuid)
  from public, anon, authenticated;
grant execute on function public.read_shared_invite(uuid), public.manage_shared_invite(uuid,text,uuid,bytea) to authenticated;
grant execute on function public.visitor_is_shared(text), public.read_day_contributions(text,uuid) to anon;

commit;

-- 20261206002700_casa_gallery.sql
begin;

-- Internal projection: no originals, filenames, storage paths or private records.
create function public.casa_visible_media(p_slug text, p_secret text, p_gallery boolean, p_days uuid[])
returns table(id uuid, day_id uuid, day_date date, day_title text, caption text, source text,
              preview_mime text, is_cover boolean, sort_position integer, is_shared boolean, annotations jsonb, has_preview boolean)
language sql stable security definer set search_path = '' as $$
  with session as (
    select i.project_id, i.scope, i.day_id from public.resolve_visitor(p_secret) i
    join public.projects p on p.id = i.project_id and p.slug = p_slug
    where i.scope in ('day','project')
  ), admin as (
    select p.id from public.projects p
    where p.slug = p_slug and p_secret is null and public.is_project_admin(p.id)
  ), allowed_web as (
    select p.id from public.projects p join public.web_publication w on w.project_id = p.id
    where p.slug = p_slug and w.mode <> 'private' and (not p_gallery or w.show_gallery)
      and p_secret is null and not exists (select 1 from admin)
  )
  select m.id, m.day_id, case when p_gallery then d.day_date else j.day_date end,
    case when p_gallery then d.title else j.title end, m.caption, 'project',
    public.project_preview_mime(m.original_mime), m.is_cover, m.position, m.is_published and j.day_id is not null, m.annotations, m.status = 'ready'
  from admin a join public.project_media m on m.project_id = a.id
  left join public.journal_days d on d.project_id = m.project_id and d.id = m.day_id
  left join public.journal_publications j on j.project_id = m.project_id and j.day_id = m.day_id
  where ((p_gallery and m.status in ('ready','original_only')) or (not p_gallery and m.status = 'ready' and m.is_published and j.day_id is not null))
    and (p_days is null or m.day_id = any(p_days))
  union all
  select m.id, m.day_id, j.day_date, j.title, m.caption, 'project',
    public.project_preview_mime(m.original_mime), m.is_cover, m.position, true, m.annotations, true
  from session i join public.project_media m on m.project_id = i.project_id
  join public.journal_publications j on j.project_id = m.project_id and j.day_id = m.day_id
  where m.status = 'ready' and m.is_published and (i.scope = 'project' or i.day_id = m.day_id)
    and (p_days is null or m.day_id = any(p_days))
  union all
  select m.id, c.day_id, case when p_gallery then d.day_date else j.day_date end,
    case when p_gallery then d.title else j.title end, '', 'guest',
    coalesce(m.preview_mime, public.project_preview_mime(m.original_mime)), false, 0,
    m.state = 'ready' and j.day_id is not null, m.annotations, m.state = 'ready'
  from admin a join public.visitor_contributions c on c.project_id = a.id and c.status = 'approved'
  join public.guest_media m on m.project_id = c.project_id and m.contribution_id = c.id
    and (m.state = 'ready' or (p_gallery and m.state = 'original_only' and m.original_mime like 'image/%'))
  left join public.journal_days d on d.project_id = c.project_id and d.id = c.day_id
  left join public.journal_publications j on j.project_id = c.project_id and j.day_id = c.day_id
  where (p_gallery or j.day_id is not null) and (p_days is null or c.day_id = any(p_days))
  union all
  select m.id, c.day_id, j.day_date, j.title, '', 'guest', m.preview_mime, false, 0, true, m.annotations, true
  from session i join public.visitor_contributions c on c.project_id = i.project_id and c.status = 'approved'
  join public.guest_media m on m.project_id = c.project_id and m.contribution_id = c.id and m.state = 'ready'
  join public.journal_publications j on j.project_id = c.project_id and j.day_id = c.day_id
  where (i.scope = 'project' or i.day_id = c.day_id) and (p_days is null or c.day_id = any(p_days))
  union all
  select m.id, m.day_id, m.day_date, j.title, m.caption, case when m.kind = 'photo' then 'project' else 'guest' end,
    m.preview_mime, m.is_cover, m.position, true, '[]'::jsonb, true
  from allowed_web w join public.web_live_media m on m.project_id = w.id
  join public.web_live_days j on j.project_id = m.project_id and j.day_id = m.day_id
  where (p_days is null or m.day_id = any(p_days))
$$;

create function public.read_casa_gallery(p_slug text, p_secret text, p_day uuid, p_kind text, p_source text, p_offset integer, p_limit integer)
returns table(id uuid, day_id uuid, day_date date, day_title text, caption text, source text,
              preview_mime text, is_cover boolean, sort_position integer, is_shared boolean, annotations jsonb, has_preview boolean)
language sql stable security definer set search_path = '' as $$
  select m.* from public.casa_visible_media(p_slug, p_secret, true,
    case when p_day is not null then array[p_day] end) m
  where (p_kind is null or m.preview_mime = p_kind) and (p_source is null or m.source = p_source)
  order by m.day_date desc nulls last, m.day_id, m.is_cover desc, m.sort_position, m.source, m.id
  offset greatest(0, least(p_offset, 100000)) limit greatest(1, least(p_limit, 49))
$$;

create function public.read_casa_day_cards(p_slug text, p_secret text, p_days uuid[])
returns table(day_id uuid, cover_id uuid, cover_source text, photo_count integer, contribution_count integer, excerpt text)
language sql stable security definer set search_path = '' as $$
  with requested as (
    select distinct x from unnest(p_days[1:100]) x
  ), readable as (
    select d.day_id, d.project_id, d.summary, d.blocks, (p_secret is null and not public.is_project_admin(d.project_id)) as is_web
    from requested r join public.journal_publications d on d.day_id = r.x
    join public.projects p on p.id = d.project_id and p.slug = p_slug
    where (p_secret is not null and exists (
      select 1 from public.resolve_visitor(p_secret) i where i.project_id = d.project_id
      and (i.scope = 'project' or (i.scope = 'day' and i.day_id = d.day_id))
    )) or (p_secret is null and (public.is_project_admin(d.project_id) or exists (
      select 1 from public.web_live_days w where w.project_id = d.project_id and w.day_id = d.day_id
    )))
  ), photos as (
    select m.* from public.casa_visible_media(p_slug, p_secret, false, p_days[1:100]) m
    where m.preview_mime = 'image/webp'
  )
  select d.day_id, cover.id, cover.source,
    (select count(*)::integer from photos m where m.day_id = d.day_id),
    case when d.is_web then (
      select count(distinct g.contribution_id)::integer
      from public.web_live_media m join public.guest_media g on g.id = m.id and g.project_id = m.project_id
      where m.project_id = d.project_id and m.day_id = d.day_id and m.kind = 'guest'
    ) else (
      select count(*)::integer from public.visitor_contributions c
      where c.project_id = d.project_id and c.day_id = d.day_id and c.status = 'approved'
    ) end,
    left(coalesce(nullif(btrim(d.summary), ''), (
      select nullif(btrim(e.block->>'text'), '') from jsonb_array_elements(d.blocks) with ordinality e(block, n)
      where e.block->>'kind' = 'text' and btrim(e.block->>'text') <> '' order by e.n limit 1
    ), ''), 240)
  from readable d
  left join lateral (
    select m.id, m.source from photos m where m.day_id = d.day_id
    order by m.is_cover desc, (m.source = 'project') desc, m.sort_position, m.id limit 1
  ) cover on true
$$;

revoke all on function public.casa_visible_media(text,text,boolean,uuid[]),
  public.read_casa_gallery(text,text,uuid,text,text,integer,integer),
  public.read_casa_day_cards(text,text,uuid[]) from public, anon, authenticated;
grant execute on function public.read_casa_gallery(text,text,uuid,text,text,integer,integer),
  public.read_casa_day_cards(text,text,uuid[]) to anon, authenticated;

commit;

-- 20261206002800_casa_day_media.sql
begin;

alter table public.project_media
  add column share_with_day boolean not null default false,
  add column day_cover_requested boolean not null default false;
grant insert (share_with_day) on public.project_media to authenticated;

-- A media move or a deleted day never carries its publication intent to another day.
create function public.reset_day_media_selection() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.day_id is not null and old.day_id is distinct from new.day_id then
    new.share_with_day := false;
    new.day_cover_requested := false;
  end if;
  return new;
end;
$$;
revoke all on function public.reset_day_media_selection() from public, anon, authenticated;
create trigger reset_day_media_selection before update of day_id on public.project_media
  for each row execute function public.reset_day_media_selection();

create function public.ensure_mobile_draft(p_project uuid, p_day uuid, p_date date, p_title text)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_project_admin(p_project) or btrim(p_title) = '' then return null; end if;
  insert into public.journal_days(id, project_id, day_date, title) values (p_day, p_project, p_date, btrim(p_title))
    on conflict (id) do nothing;
  return (select d.version from public.journal_days d where d.project_id = p_project and d.id = p_day);
end;
$$;

create function public.edit_day_media(p_project uuid, p_day uuid, p_media uuid, p_operation text, p_caption text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  item public.project_media;
  ordered uuid[];
  old_index integer;
  next_index integer;
begin
  if not public.is_project_admin(p_project) then return false; end if;
  perform 1 from public.journal_days where project_id = p_project and id = p_day for update;
  if not found then return false; end if;
  if p_operation = 'attach' then
    update public.project_media m set day_id = p_day, share_with_day = true
    where m.project_id = p_project and m.id = p_media and m.day_id is null
      and m.status in ('ready','original_only') and not m.is_published
      and not exists (select 1 from public.defect_photos f where f.project_id = p_project and f.photo_id = m.id);
    return found;
  end if;
  select * into item from public.project_media
    where project_id = p_project and day_id = p_day and id = p_media and status <> 'pending'
    for update;
  if not found then return false; end if;
  if p_operation = 'detach' then
    if exists (
      select 1 from (
        select blocks from public.journal_days where project_id = p_project and id = p_day
        union all
        select blocks from public.journal_publications where project_id = p_project and day_id = p_day
      ) d cross join lateral jsonb_array_elements(d.blocks) e(block)
      where e.block->'mediaIds' ? p_media::text
    ) then return false; end if;
    update public.project_media set day_id = null, is_published = false, is_cover = false,
      share_with_day = false, day_cover_requested = false where project_id = p_project and id = p_media;
  elsif p_operation = 'cover' and item.status = 'ready' and item.original_mime like 'image/%'
    and (item.share_with_day or item.is_published) then
    update public.project_media m set day_cover_requested = (id = p_media)
      where m.project_id = p_project and m.day_id = p_day and (m.day_cover_requested or m.id = p_media);
  elsif p_operation = 'caption' and p_caption is not null and length(p_caption) <= 500 then
    update public.project_media set caption = btrim(p_caption) where project_id = p_project and id = p_media;
  elsif p_operation in ('earlier','later') then
    select array_agg(m.id order by m.position, m.created_at desc, m.id) into ordered from public.project_media m
      where m.project_id = p_project and m.day_id = p_day and m.status <> 'pending';
    old_index := array_position(ordered, p_media);
    next_index := old_index + case when p_operation = 'earlier' then -1 else 1 end;
    if array_length(ordered, 1) > 10000 or next_index < 1 or next_index > array_length(ordered, 1) then return false; end if;
    update public.project_media m set position = case n when old_index then next_index when next_index then old_index else n end
      from unnest(ordered) with ordinality r(id, n) where m.project_id = p_project and m.id = r.id;
  else
    return false;
  end if;
  return true;
end;
$$;

create function public.publish_mobile_day(p_project uuid, p_day uuid, p_version integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  cover uuid;
begin
  if not public.is_project_admin(p_project) then return false; end if;
  perform 1 from public.journal_days where project_id = p_project and id = p_day and version = p_version for update;
  if not found then return false; end if;
  update public.project_media m set is_published = true, share_with_day = false
    where m.project_id = p_project and m.day_id = p_day and m.status = 'ready' and m.share_with_day;
  select m.id into cover from public.project_media m where m.project_id = p_project and m.day_id = p_day
    and m.day_cover_requested and m.is_published and m.status = 'ready' and m.original_mime like 'image/%'
    order by m.id limit 1;
  if cover is not null then
    update public.project_media set is_cover = false
      where project_id = p_project and day_id = p_day and id <> cover and is_cover;
    update public.project_media set is_cover = true, day_cover_requested = false
      where project_id = p_project and id = cover;
  end if;
  -- Inline-media checks run against the same transaction. An error rolls back every release.
  if not public.change_journal_publication(p_project, p_day, p_version, true) then
    raise exception using errcode = '40001', message = 'Journal publication changed';
  end if;
  return true;
end;
$$;

revoke all on function public.ensure_mobile_draft(uuid,uuid,date,text),
  public.edit_day_media(uuid,uuid,uuid,text,text), public.publish_mobile_day(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.ensure_mobile_draft(uuid,uuid,date,text),
  public.edit_day_media(uuid,uuid,uuid,text,text), public.publish_mobile_day(uuid,uuid,integer) to authenticated;

commit;

