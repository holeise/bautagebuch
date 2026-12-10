begin;

create table public.web_publication (
  project_id uuid primary key references public.projects(id) on delete cascade,
  mode text not null default 'private' check (mode in ('private','public','mixed')),
  show_home boolean not null default false,
  show_gallery boolean not null default false,
  confirmed_dashboard jsonb
);
create table public.web_days (
  project_id uuid not null,
  day_id uuid not null,
  published_version integer not null,
  primary key(project_id,day_id),
  foreign key(project_id,day_id) references public.journal_days(project_id,id) on delete cascade
);
create table public.web_photos (
  project_id uuid not null,
  id uuid not null,
  day_id uuid not null,
  caption text not null,
  primary key(project_id,id),
  foreign key(project_id,day_id) references public.journal_days(project_id,id) on delete cascade,
  foreign key(project_id,id) references public.project_media(project_id,id) on delete cascade
);
create unique index guest_media_project_id_uidx on public.guest_media(project_id,id);
create table public.web_guest_media (
  project_id uuid not null,
  id uuid not null,
  day_id uuid not null,
  primary key(project_id,id),
  foreign key(project_id,day_id) references public.journal_days(project_id,id) on delete cascade,
  foreign key(project_id,id) references public.guest_media(project_id,id) on delete cascade
);
create index public_photos_day_idx on public.web_photos(project_id,day_id);
create index public_guests_day_idx on public.web_guest_media(project_id,day_id);

alter table public.web_publication enable row level security;
alter table public.web_days enable row level security;
alter table public.web_photos enable row level security;
alter table public.web_guest_media enable row level security;
revoke all on public.web_publication, public.web_days, public.web_photos, public.web_guest_media from public, anon, authenticated;
grant select on public.web_publication, public.web_days, public.web_photos, public.web_guest_media to authenticated;
create policy web_publication_admin on public.web_publication for select to authenticated using (public.is_project_admin(project_id));
create policy web_days_admin on public.web_days for select to authenticated using (public.is_project_admin(project_id));
create policy web_photos_admin on public.web_photos for select to authenticated using (public.is_project_admin(project_id));
create policy web_guest_media_admin on public.web_guest_media for select to authenticated using (public.is_project_admin(project_id));

create function public.save_web_mode(p_project uuid,p_mode text,p_home boolean,p_gallery boolean,p_confirm boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  dashboard jsonb;
begin
  if not public.is_project_admin(p_project) or p_mode not in ('private','public','mixed')
    or (p_mode <> 'private' and p_confirm is distinct from true) then return false; end if;
  if p_mode = 'public' or (p_mode = 'mixed' and p_home) then
    select jsonb_build_object('name',s.name,'description',s.description,'phase',s.phase,'progress',s.progress,
      'milestones',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'date',m.milestone_date,'title',m.title) order by m.milestone_date,m.id)
        from public.project_milestones m where m.project_id = s.project_id and m.is_published),'[]'::jsonb))
      into dashboard from public.project_public_settings s where s.project_id = p_project and s.is_published;
  end if;
  insert into public.web_publication(project_id,mode,show_home,show_gallery,confirmed_dashboard)
    values (p_project,p_mode,p_mode = 'public' or (p_mode = 'mixed' and p_home),
      p_mode = 'public' or (p_mode = 'mixed' and p_gallery),dashboard)
  on conflict (project_id) do update set mode = excluded.mode, show_home = excluded.show_home, show_gallery = excluded.show_gallery,
    confirmed_dashboard = excluded.confirmed_dashboard;
  if p_mode = 'private' then
    delete from public.web_days where project_id = p_project;
    delete from public.web_photos where project_id = p_project;
    delete from public.web_guest_media where project_id = p_project;
  end if;
  return true;
end;
$$;

create function public.share_web_content(p_project uuid,p_kind text,p_id uuid,p_share boolean,p_confirm boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) or p_kind not in ('day','photo','guest') or
    (p_share and p_confirm is distinct from true) then return false; end if;
  perform 1 from public.web_publication where project_id = p_project and mode <> 'private' for update;
  if not found then return false; end if;
  if p_kind = 'day' then
    if not p_share then
      delete from public.web_photos where project_id = p_project and day_id = p_id;
      delete from public.web_guest_media where project_id = p_project and day_id = p_id;
      delete from public.web_days where project_id = p_project and day_id = p_id;
    else
      insert into public.web_days
        select p_project, d.day_id, d.published_version from public.journal_publications d where d.project_id = p_project and d.day_id = p_id
        on conflict (project_id,day_id) do update set published_version = excluded.published_version;
    end if;
  elsif p_kind = 'photo' then
    if not p_share then
      delete from public.web_photos where project_id = p_project and id = p_id;
    else
      insert into public.web_photos
        select p_project, m.id, m.day_id, m.caption from public.project_media m
        join public.web_days d on d.project_id = m.project_id and d.day_id = m.day_id
        join public.journal_publications j on j.project_id = d.project_id and j.day_id = d.day_id and j.published_version = d.published_version
        where m.project_id = p_project and m.id = p_id and m.status = 'ready' and m.is_published
        on conflict (project_id,id) do update set day_id = excluded.day_id, caption = excluded.caption;
    end if;
  else
    if not p_share then
      delete from public.web_guest_media where project_id = p_project and id = p_id;
    else
      insert into public.web_guest_media
        select p_project, m.id, m.day_id from public.approved_guest_media m
        join public.web_days d on d.project_id = m.project_id and d.day_id = m.day_id
        join public.journal_publications j on j.project_id = d.project_id and j.day_id = d.day_id and j.published_version = d.published_version
        where m.project_id = p_project and m.id = p_id
        on conflict (project_id,id) do update set day_id = excluded.day_id;
    end if;
  end if;
  return found;
end;
$$;

-- An approval must never reappear after the underlying publication was withdrawn or moved.
create function public.withdraw_web_content() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'journal_publications' then
    delete from public.web_days where project_id = old.project_id and day_id = old.day_id;
    delete from public.web_photos where project_id = old.project_id and day_id = old.day_id;
    delete from public.web_guest_media where project_id = old.project_id and day_id = old.day_id;
  elsif tg_table_name = 'project_media' then
    if not new.is_published or new.day_id is distinct from old.day_id or new.status <> 'ready' then
      delete from public.web_photos where project_id = old.project_id and id = old.id;
    end if;
  else
    if new.status <> 'approved' or new.day_id is distinct from old.day_id then
      delete from public.web_guest_media w using public.guest_media m
        where w.project_id = m.project_id and w.id = m.id and m.project_id = old.project_id and m.contribution_id = old.id;
    end if;
  end if;
  return null;
end;
$$;
create function public.withdraw_web_dashboard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or new.is_published is distinct from true then
    update public.web_publication set confirmed_dashboard = null where project_id = old.project_id;
  end if;
  return null;
end;
$$;
create trigger withdraw_web_dashboard after update of is_published or delete on public.project_public_settings
  for each row when (old.is_published) execute function public.withdraw_web_dashboard();
revoke all on function public.withdraw_web_dashboard() from public, anon, authenticated;

create trigger withdraw_web_day after update of published_version or delete on public.journal_publications
  for each row execute function public.withdraw_web_content();
create trigger withdraw_web_photo after update of is_published, day_id, status on public.project_media
  for each row execute function public.withdraw_web_content();
create trigger withdraw_web_guest after update of status, day_id on public.visitor_contributions
  for each row execute function public.withdraw_web_content();

create view public.web_live_days as
select j.* from public.web_publication w
  join public.web_days d on d.project_id = w.project_id
  join public.journal_publications j on j.project_id = d.project_id and j.day_id = d.day_id and j.published_version = d.published_version
  where w.mode <> 'private';

create view public.web_live_media as
select p.project_id, p.id, p.day_id, p.caption, m.is_cover, m.position, j.day_date, 'photo'::text as kind, 'image/webp'::text as preview_mime
  from public.web_photos p join public.web_live_days j on j.project_id = p.project_id and j.day_id = p.day_id
  join public.project_media m on m.project_id = p.project_id and m.id = p.id and m.day_id = p.day_id
  where m.is_published and m.status = 'ready'
union all
select g.project_id,g.id,g.day_id,'',false,0,j.day_date,'guest',m.preview_mime
  from public.web_guest_media g join public.web_live_days j on j.project_id = g.project_id and j.day_id = g.day_id
  join public.approved_guest_media m on m.project_id = g.project_id and m.id = g.id and m.day_id = g.day_id;
revoke all on public.web_live_days, public.web_live_media from public, anon, authenticated;

create function public.web_access(p_slug text)
returns table (mode text, show_home boolean, show_gallery boolean)
language sql stable security definer set search_path = ''
as $$
  select w.mode,w.show_home,w.show_gallery from public.projects p join public.web_publication w on w.project_id = p.id
  where p.slug = p_slug and w.mode <> 'private'
$$;

create function public.read_web_dashboard(p_slug text)
returns table (name text, description text, phase text, progress smallint, milestones jsonb)
language sql stable security definer set search_path = ''
as $$
  select w.confirmed_dashboard->>'name', w.confirmed_dashboard->>'description', w.confirmed_dashboard->>'phase',
    (w.confirmed_dashboard->>'progress')::smallint,
    coalesce((select jsonb_agg(e.item - 'id' order by e.position)
      from jsonb_array_elements(w.confirmed_dashboard->'milestones') with ordinality e(item,position)
      join public.project_milestones m on m.project_id = p.id and m.id::text = e.item->>'id' and m.is_published), '[]'::jsonb)
  from public.projects p join public.web_publication w on w.project_id = p.id
  join public.project_public_settings s on s.project_id = p.id
  where p.slug = p_slug and w.mode <> 'private' and w.show_home and s.is_published and w.confirmed_dashboard is not null
$$;

create function public.read_web_days(p_slug text,p_before date,p_after date,p_offset integer,p_limit integer,p_query text,p_phase text,p_trade text)
returns table (day_id uuid, day_date date, title text, summary text, phase text, trade text)
language sql stable security definer set search_path = ''
as $$
  select j.day_id,j.day_date,j.title,j.summary,j.phase,j.trade
  from public.projects p join public.web_live_days j on j.project_id = p.id
  where p.slug = p_slug and (p_before is null or j.day_date <= p_before) and (p_after is null or j.day_date >= p_after)
    and (p_query is null or strpos(lower(j.title),lower(left(p_query,160))) > 0) and (p_phase is null or j.phase = p_phase) and (p_trade is null or j.trade = p_trade)
  order by j.day_date desc,j.day_id offset greatest(0,p_offset) limit greatest(1,least(p_limit,100))
$$;

create function public.read_web_day(p_slug text,p_day uuid)
returns table (day_id uuid, day_date date, title text, summary text, phase text, trade text, weather text, work_done text, moments text, blocks jsonb)
language sql stable security definer set search_path = ''
as $$
  select j.day_id,j.day_date,j.title,j.summary,j.phase,j.trade,j.weather,j.work_done,j.moments,
    coalesce((select jsonb_agg(e.block order by e.position) from jsonb_array_elements(j.blocks) with ordinality e(block,position)
      where e.block->>'kind' not in ('image','video','gallery') or (
        jsonb_array_length(coalesce(e.block->'mediaIds','[]')) > 0
        and not exists (select 1 from jsonb_array_elements_text(coalesce(e.block->'mediaIds','[]')) a(id)
          where not exists (select 1 from public.web_live_media m where m.project_id = j.project_id and m.day_id = j.day_id and m.id::text = a.id))
      )), '[]'::jsonb)
  from public.projects p join public.web_live_days j on j.project_id = p.id where p.slug = p_slug and j.day_id = p_day
$$;

create function public.read_web_media(p_slug text,p_day uuid,p_kind text,p_offset integer,p_limit integer)
returns table (id uuid,day_id uuid,caption text,is_cover boolean,preview_mime text)
language sql stable security definer set search_path = ''
as $$
  select m.id,m.day_id,m.caption,m.is_cover,m.preview_mime from public.projects p
  join public.web_publication w on w.project_id = p.id join public.web_live_media m on m.project_id = p.id
  where p.slug = p_slug and m.kind = p_kind
    and ((p_day is null and w.show_gallery) or m.day_id = p_day)
  order by m.day_date desc, m.is_cover desc, m.position, m.id
  offset greatest(0,p_offset) limit greatest(1,least(100,p_limit))
$$;

create function public.web_counts(p_slug text)
returns table (days integer, photos integer, guests integer)
language sql stable security definer set search_path = ''
as $$
  select (select count(*)::integer from public.web_live_days where project_id = p.id),
    case when w.show_gallery then (select count(*)::integer from public.web_live_media where project_id = p.id and kind = 'photo') else 0 end,
    case when w.show_gallery then (select count(*)::integer from public.web_live_media where project_id = p.id and kind = 'guest') else 0 end
    from public.projects p join public.web_publication w on w.project_id = p.id where p.slug = p_slug and w.mode <> 'private'
$$;

-- The signing service receives just the project UUID and MIME of a released derivative.
create function public.resolve_web_preview(p_slug text,p_id uuid,p_kind text)
returns table (project_id uuid, preview_mime text)
language sql stable security definer set search_path = ''
as $$
  select p.id,m.preview_mime from public.projects p join public.web_live_media m on m.project_id = p.id
    where p.slug = p_slug and m.id = p_id and m.kind = p_kind
$$;

revoke all on function public.save_web_mode(uuid,text,boolean,boolean,boolean), public.share_web_content(uuid,text,uuid,boolean,boolean),
  public.withdraw_web_content(), public.web_access(text), public.read_web_dashboard(text), public.read_web_days(text,date,date,integer,integer,text,text,text),
  public.read_web_day(text,uuid),public.read_web_media(text,uuid,text,integer,integer),public.web_counts(text),public.resolve_web_preview(text,uuid,text)
  from public, anon, authenticated;
grant execute on function public.save_web_mode(uuid,text,boolean,boolean,boolean), public.share_web_content(uuid,text,uuid,boolean,boolean) to authenticated;
grant execute on function public.web_access(text), public.read_web_dashboard(text), public.read_web_days(text,date,date,integer,integer,text,text,text),
  public.read_web_day(text,uuid),public.read_web_media(text,uuid,text,integer,integer),public.web_counts(text) to anon, authenticated;
grant execute on function public.resolve_web_preview(text,uuid,text) to service_role;
commit;
