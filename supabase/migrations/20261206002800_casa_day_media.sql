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
