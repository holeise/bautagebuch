-- Unser Hausbau Phase 3 – Einrichtung im Supabase SQL Editor
-- Dieses Skript einmalig in einem neuen Supabase-Projekt ausführen.
-- Es setzt die von Supabase angelegten Auth- und Storage-Schemata voraus.
-- Die 25 Migrationen behalten ihre ursprünglichen Transaktionsgrenzen.
-- Bei einem späteren Fehler bleiben bereits abgeschlossene Transaktionen bestehen.
-- Projekt und erstes Administratorkonto anschließend gemäß README.md einrichten.

-- 20261206000100_phase_1.sql
begin;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  membership_version bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.project_public_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  description text not null default '' check (length(description) <= 1600),
  phase text not null default '' check (length(phase) <= 100),
  progress smallint check (progress between 0 and 100),
  is_published boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (length(display_name) <= 120),
  created_at timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null default 'admin' check (role = 'admin'),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_members_user_idx on public.project_members(user_id);

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  milestone_date date,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create index project_milestones_project_idx on public.project_milestones(project_id, milestone_date);

alter table public.projects enable row level security;
alter table public.project_public_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.project_members enable row level security;
alter table public.project_milestones enable row level security;

revoke all on public.projects, public.project_public_settings, public.profiles,
  public.project_members, public.project_milestones from public, anon, authenticated;
grant select on public.projects, public.project_public_settings, public.profiles,
  public.project_members, public.project_milestones to authenticated;
grant update (name, description, phase, progress, is_published)
  on public.project_public_settings to authenticated;

create function public.is_project_admin(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members as member
    join auth.users as account on account.id = member.user_id
    where member.project_id = p_project_id and member.user_id = (select auth.uid())
      and member.role = 'admin' and account.email_confirmed_at is not null
  );
$$;

revoke all on function public.is_project_admin(uuid) from public, anon, authenticated;
grant execute on function public.is_project_admin(uuid) to authenticated;

create policy project_read on public.projects
  for select to authenticated using (public.is_project_admin(id));
create policy settings_read on public.project_public_settings
  for select to authenticated using (public.is_project_admin(project_id));
create policy settings_update on public.project_public_settings
  for update to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy own_profile_read on public.profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy members_read on public.project_members
  for select to authenticated using (public.is_project_admin(project_id));
create policy milestones_read on public.project_milestones
  for select to authenticated using (public.is_project_admin(project_id));

create function public.set_project_settings_timestamp()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function public.set_project_settings_timestamp() from public, anon, authenticated;

create trigger project_settings_timestamp before update on public.project_public_settings
  for each row execute function public.set_project_settings_timestamp();

-- Anonymous callers receive only this projection. No IDs, internal timestamps or member records.
create function public.read_public_project(p_slug text)
returns table (name text, description text, phase text, progress smallint, milestones jsonb)
language sql stable security definer set search_path = ''
as $$
  select settings.name, settings.description, settings.phase, settings.progress,
    coalesce((
      select jsonb_agg(
        jsonb_build_object('title', milestone.title, 'date', milestone.milestone_date)
        order by milestone.milestone_date nulls last, milestone.id
      )
      from public.project_milestones as milestone
      where milestone.project_id = project.id and milestone.is_published
    ), '[]'::jsonb)
  from public.projects as project
  join public.project_public_settings as settings on settings.project_id = project.id
  where project.slug = p_slug and settings.is_published;
$$;

revoke all on function public.read_public_project(text) from public, anon, authenticated;
grant execute on function public.read_public_project(text) to anon, authenticated;

create function public.list_project_admins(p_project_id uuid)
returns table (user_id uuid, email text, joined_at timestamptz, invitation_pending boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project_id) then
    raise exception 'Projektzugriff verweigert' using errcode = '42501';
  end if;
  return query
    select member.user_id, account.email::text, member.created_at, account.email_confirmed_at is null
    from public.project_members as member
    join auth.users as account on account.id = member.user_id
    where member.project_id = p_project_id
    order by member.created_at, member.user_id;
end;
$$;

-- Membership changes serialize on the same project row. Direct writes by app roles are revoked.
-- An invited account must confirm its address before it can count toward the last active admin.
create function public.add_project_admin(p_project_id uuid, p_email text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  target_user_id uuid;
begin
  if not public.is_project_admin(p_project_id) then
    raise exception 'Projektzugriff verweigert' using errcode = '42501';
  end if;
  update public.projects set membership_version = membership_version + 1 where id = p_project_id;
  if not public.is_project_admin(p_project_id) then
    raise exception 'Projektzugriff verweigert' using errcode = '42501';
  end if;

  select id into strict target_user_id
    from auth.users
    where lower(email) = lower(btrim(p_email)) and (email_confirmed_at is not null or invited_at is not null);

  insert into public.project_members (project_id, user_id)
    values (p_project_id, target_user_id) on conflict do nothing;
  if found then
    return 'added';
  end if;
  return 'already_member';
exception
  when no_data_found then return 'missing_account';
end;
$$;

create function public.remove_project_admin(p_project_id uuid, p_user_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project_id) then
    raise exception 'Projektzugriff verweigert' using errcode = '42501';
  end if;
  update public.projects set membership_version = membership_version + 1 where id = p_project_id;
  if not public.is_project_admin(p_project_id) then
    raise exception 'Projektzugriff verweigert' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.project_members where project_id = p_project_id and user_id = p_user_id
  ) then
    return 'missing_member';
  end if;

  if not exists (
    select 1 from public.project_members as member
    join auth.users as account on account.id = member.user_id
    where member.project_id = p_project_id and member.user_id <> p_user_id
      and account.email_confirmed_at is not null
  ) then
    -- A pending invitation can still be removed if the active admin is the caller.
    if exists (
      select 1 from auth.users where id = p_user_id and email_confirmed_at is not null
    ) then
      return 'last_admin';
    end if;
  end if;

  delete from public.project_members where project_id = p_project_id and user_id = p_user_id;
  return 'removed';
end;
$$;

revoke all on function public.list_project_admins(uuid), public.add_project_admin(uuid, text),
  public.remove_project_admin(uuid, uuid) from public, anon, authenticated;
grant execute on function public.list_project_admins(uuid), public.add_project_admin(uuid, text),
  public.remove_project_admin(uuid, uuid) to authenticated;

commit;

-- 20261206000200_private_access.sql
begin;

-- Keep the phase-1 data and remove its anonymous entry point.
revoke execute on function public.read_public_project(text) from public, anon, authenticated;

create table public.visitor_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 100),
  scope text not null check (scope in ('project', 'upload')),
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz
);
create index visitor_invites_project_idx on public.visitor_invites(project_id, created_at desc);

create table public.visitor_sessions (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references public.visitor_invites(id) on delete cascade,
  secret_hash bytea not null unique check (octet_length(secret_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index visitor_sessions_invite_idx on public.visitor_sessions(invite_id, created_at desc);

alter table public.visitor_invites enable row level security;
alter table public.visitor_sessions enable row level security;
revoke all on public.visitor_invites, public.visitor_sessions from public, anon, authenticated;
grant select (id, project_id, label, scope, created_at, expires_at, revoked_at)
  on public.visitor_invites to authenticated;
grant insert (project_id, label, scope, token_hash, expires_at),
      update (token_hash, revoked_at, expires_at)
  on public.visitor_invites to authenticated;

create policy visitor_invite_admin_read on public.visitor_invites
  for select to authenticated using (public.is_project_admin(project_id));
create policy visitor_invite_admin_insert on public.visitor_invites
  for insert to authenticated with check (public.is_project_admin(project_id));
create policy visitor_invite_admin_update on public.visitor_invites
  for update to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

-- Any rotation or deactivation terminates previously issued sessions atomically.
create function public.invalidate_visitor_sessions() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  if new.token_hash is distinct from old.token_hash
    or new.revoked_at is distinct from old.revoked_at
    or new.expires_at is distinct from old.expires_at then
    delete from public.visitor_sessions where invite_id = old.id;
  end if;
  return new;
end;
$$;
revoke all on function public.invalidate_visitor_sessions() from public, anon, authenticated;
create trigger visitor_invite_changed after update on public.visitor_invites
  for each row execute function public.invalidate_visitor_sessions();

create function public.exchange_visitor_invite(p_token text, p_secret text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  invitation public.visitor_invites;
begin
  if p_token is null or p_secret is null or p_token = p_secret
    or p_token !~ '^[A-Za-z0-9_-]{43}$' or p_secret !~ '^[A-Za-z0-9_-]{43}$' then
    return null;
  end if;
  select * into invitation from public.visitor_invites
    where token_hash = sha256(convert_to(p_token, 'UTF8'))
      and revoked_at is null and (expires_at is null or expires_at > now())
    for update;
  if not found then return null; end if;
  delete from public.visitor_sessions where invite_id = invitation.id and expires_at <= now();
  if (select count(*) from public.visitor_sessions
      where invite_id = invitation.id and created_at > now() - interval '1 hour') >= 60 then
    return null;
  end if;
  insert into public.visitor_sessions(invite_id, secret_hash, expires_at)
    values (invitation.id, sha256(convert_to(p_secret, 'UTF8')),
      least(now() + interval '7 days', invitation.expires_at))
    on conflict (secret_hash) do nothing;
  if not found then return null; end if;
  return invitation.scope;
end;
$$;

-- Internal lookup reused by narrowly scoped visitor projections.
create function public.resolve_visitor(p_secret text)
returns setof public.visitor_invites language sql stable security definer set search_path = ''
as $$
  select i.* from public.visitor_sessions s join public.visitor_invites i on i.id = s.invite_id
  where p_secret ~ '^[A-Za-z0-9_-]{43}$'
    and s.secret_hash = sha256(convert_to(p_secret, 'UTF8'))
    and s.expires_at > now() and i.revoked_at is null
    and (i.expires_at is null or i.expires_at > now())
$$;

create function public.visitor_access(p_secret text)
returns text language sql stable security definer set search_path = ''
as $$
  select scope from public.resolve_visitor(p_secret)
$$;

create function public.read_visitor_project(p_secret text)
returns table (name text, description text, phase text, progress smallint, milestones jsonb)
language sql stable security definer set search_path = ''
as $$
  select s.name, s.description, s.phase, s.progress,
    coalesce((select jsonb_agg(jsonb_build_object('title', m.title, 'date', m.milestone_date)
                    order by m.milestone_date nulls last, m.created_at)
              from public.project_milestones m where m.project_id = i.project_id and m.is_published), '[]'::jsonb)
  from public.resolve_visitor(p_secret) i
  join public.project_public_settings s on s.project_id = i.project_id
  where i.scope = 'project' and s.is_published
$$;
revoke all on function public.resolve_visitor(text), public.exchange_visitor_invite(text, text),
  public.visitor_access(text), public.read_visitor_project(text) from public, anon, authenticated;
grant execute on function public.exchange_visitor_invite(text, text), public.visitor_access(text),
  public.read_visitor_project(text) to anon;

commit;

-- 20261206000300_journal.sql
begin;

create function public.valid_journal_blocks(blocks jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(blocks) = 'array' then
    jsonb_array_length(blocks) <= 60 and not exists (
      select 1 from jsonb_array_elements(blocks) b
      where jsonb_typeof(b) <> 'object'
        or (b->>'kind' in ('text', 'heading', 'quote')) is not true
        or jsonb_typeof(b->'text') is distinct from 'string'
        or char_length(b->>'text') > 4000
    )
    else false end
$$;

create table public.journal_days (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  day_date date not null check (day_date between date '1900-01-01' and date '2200-12-31'),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  summary text not null default '' check (char_length(summary) <= 1000),
  phase text not null default '' check (char_length(phase) <= 100),
  trade text not null default '' check (char_length(trade) <= 100),
  weather text not null default '' check (char_length(weather) <= 300),
  work_done text not null default '' check (char_length(work_done) <= 4000),
  moments text not null default '' check (char_length(moments) <= 4000),
  open_issues text not null default '' check (char_length(open_issues) <= 4000),
  next_steps text not null default '' check (char_length(next_steps) <= 4000),
  blocks jsonb not null default '[]'::jsonb check (public.valid_journal_blocks(blocks)),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, id)
);
create index journal_days_order_idx on public.journal_days(project_id, day_date desc, id);

create table public.journal_publications (
  day_id uuid primary key,
  project_id uuid not null,
  day_date date not null,
  title text not null,
  summary text not null,
  phase text not null,
  trade text not null,
  weather text not null,
  work_done text not null,
  moments text not null,
  blocks jsonb not null,
  published_version integer not null,
  published_at timestamptz not null default now(),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade
);
create index journal_publications_order_idx on public.journal_publications(project_id, day_date desc, day_id);

alter table public.journal_days enable row level security;
alter table public.journal_publications enable row level security;
revoke all on public.journal_days, public.journal_publications from public, anon, authenticated;
grant select, delete on public.journal_days to authenticated;
grant insert (project_id, day_date, title) on public.journal_days to authenticated;
grant update (day_date, title, summary, phase, trade, weather, work_done, moments, open_issues, next_steps, blocks)
  on public.journal_days to authenticated;
grant select on public.journal_publications to authenticated;

create policy journal_days_admin on public.journal_days to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy journal_publications_admin on public.journal_publications for select to authenticated
  using (public.is_project_admin(project_id));

create function public.update_journal_version() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.update_journal_version() from public, anon, authenticated;
create trigger journal_version before update on public.journal_days
  for each row execute function public.update_journal_version();

create function public.change_journal_publication(p_project_id uuid, p_day_id uuid, p_version integer, p_publish boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  draft public.journal_days;
begin
  if not public.is_project_admin(p_project_id) then return false; end if;
  select * into draft from public.journal_days
    where project_id = p_project_id and id = p_day_id for update;
  if not found or p_version is distinct from draft.version or p_publish is null then return false; end if;

  if not p_publish then
    delete from public.journal_publications where project_id = p_project_id and day_id = p_day_id;
  else
    insert into public.journal_publications (day_id, project_id, day_date, title, summary, phase, trade, weather, work_done, moments, blocks, published_version)
      values (draft.id, draft.project_id, draft.day_date, draft.title, draft.summary, draft.phase, draft.trade,
              draft.weather, draft.work_done, draft.moments, draft.blocks, draft.version)
      on conflict (day_id) do update set
        day_date = excluded.day_date, title = excluded.title, summary = excluded.summary,
        phase = excluded.phase, trade = excluded.trade, weather = excluded.weather,
        work_done = excluded.work_done, moments = excluded.moments, blocks = excluded.blocks,
        published_version = excluded.published_version, published_at = now();
  end if;
  return true;
end;
$$;
revoke all on function public.change_journal_publication(uuid, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.change_journal_publication(uuid, uuid, integer, boolean) to authenticated;

alter table public.visitor_invites drop constraint visitor_invites_scope_check;
alter table public.visitor_invites add column day_id uuid;
alter table public.visitor_invites add constraint visitor_invite_day_fk
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade;
alter table public.visitor_invites add constraint visitor_invites_scope_check
  check ((scope in ('project', 'upload') and day_id is null) or (scope = 'day' and day_id is not null));
grant select(day_id), insert(day_id) on public.visitor_invites to authenticated;

create function public.read_visitor_days(p_secret text, p_day_id uuid, p_before date, p_after date, p_offset integer, p_limit integer, p_query text, p_phase text, p_trade text)
returns table (day_id uuid, day_date date, title text, summary text, phase text, trade text)
language sql stable security definer set search_path = ''
as $$
  select d.day_id, d.day_date, d.title, d.summary, d.phase, d.trade
  from public.resolve_visitor(p_secret) i
  join public.journal_publications d on d.project_id = i.project_id
  where (i.scope = 'project' or (i.scope = 'day' and i.day_id = d.day_id))
    and (p_day_id is null or d.day_id = p_day_id)
    and (p_before is null or d.day_date <= p_before)
    and (p_after is null or d.day_date >= p_after)
    and (p_query is null or strpos(lower(d.title), lower(left(p_query, 160))) > 0)
    and (p_phase is null or d.phase = left(p_phase, 100))
    and (p_trade is null or d.trade = left(p_trade, 100))
  order by d.day_date desc, d.day_id
  offset greatest(p_offset, 0) limit greatest(1, least(p_limit, 100))
$$;

create function public.read_visitor_day(p_secret text, p_day_id uuid)
returns table (day_id uuid, day_date date, title text, summary text, phase text, trade text,
               weather text, work_done text, moments text, blocks jsonb)
language sql stable security definer set search_path = ''
as $$
  select d.day_id, d.day_date, d.title, d.summary, d.phase, d.trade, d.weather, d.work_done, d.moments, d.blocks
  from public.resolve_visitor(p_secret) i
  join public.journal_publications d on d.project_id = i.project_id
  where (i.scope = 'project' or (i.scope = 'day' and i.day_id = d.day_id))
    and d.day_id = p_day_id
$$;

revoke all on function public.read_visitor_days(text, uuid, date, date, integer, integer, text, text, text),
  public.read_visitor_day(text, uuid) from public, anon, authenticated;
grant execute on function public.read_visitor_days(text, uuid, date, date, integer, integer, text, text, text),
  public.read_visitor_day(text, uuid) to anon;

create function public.count_visitor_days(p_secret text)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.resolve_visitor(p_secret) i
  join public.journal_publications d on d.project_id = i.project_id
  where i.scope = 'project'
$$;
revoke all on function public.count_visitor_days(text) from public, anon, authenticated;
grant execute on function public.count_visitor_days(text) to anon;

commit;

-- 20261206000400_media.sql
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

-- 20261206000500_contributions.sql
begin;

create table public.visitor_contributions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  invite_id uuid references public.visitor_invites(id) on delete set null,
  day_id uuid,
  contribution_date date not null check (contribution_date between date '1900-01-01' and date '2200-12-31'),
  author_name text not null default '' check (char_length(author_name) <= 120),
  message text not null check (char_length(btrim(message)) between 1 and 6000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id)
);
create index visitor_contributions_inbox_idx on public.visitor_contributions(project_id, status, created_at desc);
create index visitor_contributions_rate_idx on public.visitor_contributions(invite_id, created_at desc);
create index visitor_contributions_day_idx on public.visitor_contributions(project_id, day_id) where status = 'approved';

alter table public.visitor_contributions enable row level security;
revoke all on public.visitor_contributions from public, anon, authenticated;
grant select, delete on public.visitor_contributions to authenticated;
grant update (day_id, contribution_date, author_name, message, status) on public.visitor_contributions to authenticated;
create policy visitor_contribution_administration on public.visitor_contributions to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

create function public.submit_visitor_contribution(
  p_secret text, p_id uuid, p_day_id uuid, p_date date, p_name text, p_message text
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  invitation public.visitor_invites;
  proposed_date date := p_date;
begin
  if p_id is null or char_length(coalesce(p_name, '')) > 120 or
    char_length(btrim(coalesce(p_message, ''))) not between 1 and 6000 then return 'invalid'; end if;

  -- Serialize submissions and synchronize with invitation rotation.
  select i.* into invitation from public.visitor_invites i
    where i.id = (select id from public.resolve_visitor(p_secret)) for update;
  if not found or not exists (select 1 from public.resolve_visitor(p_secret)) then return 'forbidden'; end if;
  if exists (select 1 from public.visitor_contributions c where c.id = p_id and c.invite_id = invitation.id) then
    return 'saved';
  end if;
  if (select count(*) from public.visitor_contributions
        where invite_id = invitation.id and created_at > now() - interval '1 hour') >= 12 then return 'limited'; end if;
  if p_day_id is not null then
    if invitation.scope = 'upload' or (invitation.scope = 'day' and invitation.day_id <> p_day_id) then return 'forbidden'; end if;
    select d.day_date into proposed_date from public.journal_publications d
      where d.day_id = p_day_id and d.project_id = invitation.project_id;
    if not found then return 'invalid'; end if;
  end if;
  if proposed_date is null or proposed_date not between date '1900-01-01' and date '2200-12-31' then return 'invalid'; end if;

  insert into public.visitor_contributions(id, project_id, invite_id, day_id, contribution_date, author_name, message)
    values (p_id, invitation.project_id, invitation.id, p_day_id, proposed_date, btrim(coalesce(p_name, '')), btrim(p_message))
    on conflict (id) do nothing;
  if not found then return 'invalid'; end if;
  return 'saved';
end;
$$;

create function public.read_visitor_contributions(p_secret text, p_day_id uuid)
returns table (id uuid, message text)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.message from public.resolve_visitor(p_secret) i
  join public.visitor_contributions c on c.project_id = i.project_id
  join public.journal_publications d on d.project_id = c.project_id and d.day_id = c.day_id
  where c.status = 'approved' and c.day_id = p_day_id
    and (i.scope = 'project' or (i.scope = 'day' and i.day_id = p_day_id))
  order by c.created_at desc, c.id
  limit 100
$$;

create function public.end_visitor_session(p_secret text)
returns void language sql security definer set search_path = ''
as $$
  delete from public.visitor_sessions
  where p_secret ~ '^[A-Za-z0-9_-]{43}$'
    and secret_hash = sha256(convert_to(p_secret, 'UTF8'))
$$;

revoke all on function public.submit_visitor_contribution(text, uuid, uuid, date, text, text),
  public.read_visitor_contributions(text, uuid), public.end_visitor_session(text) from public, anon, authenticated;
grant execute on function public.submit_visitor_contribution(text, uuid, uuid, date, text, text),
  public.read_visitor_contributions(text, uuid), public.end_visitor_session(text) to anon;

commit;

-- 20261206000600_guest_media.sql
begin;

alter table public.visitor_contributions add constraint contributions_project_id_unique unique (project_id, id);
alter table public.visitor_contributions drop constraint visitor_contributions_message_check;
alter table public.visitor_contributions add constraint visitor_contributions_message_length check (char_length(message) <= 6000);

create table public.guest_media (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  invite_id uuid references public.visitor_invites(id) on delete set null,
  owner_hash bytea not null check (octet_length(owner_hash) = 32),
  batch_id uuid not null,
  contribution_id uuid,
  original_name text not null check (char_length(btrim(original_name)) between 1 and 200),
  original_mime text not null check (original_mime in ('image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime')),
  original_bytes integer not null check (original_bytes between 1 and 41943040),
  state text not null default 'reserved' check (state in ('reserved','ready','original_only','invalid','deleting')),
  preview_mime text check (preview_mime in ('image/webp','video/mp4')),
  preview_bytes integer check (preview_bytes between 1 and 12582912),
  operation_id uuid,
  operation_until timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '4 hours',
  foreign key (project_id, contribution_id) references public.visitor_contributions(project_id, id) on delete set null (contribution_id),
  check (original_mime like 'video/%' or original_bytes <= 12582912),
  check ((preview_mime is null) = (preview_bytes is null)),
  check (state <> 'ready' or preview_mime is not null)
);
create index guest_media_project_idx on public.guest_media(project_id, created_at desc);
create index guest_media_batch_idx on public.guest_media(project_id, batch_id, owner_hash);
create index guest_media_contribution_idx on public.guest_media(project_id, contribution_id);
create index guest_media_cleanup_idx on public.guest_media(expires_at) where contribution_id is null;
create index guest_media_invite_idx on public.guest_media(invite_id, created_at desc);

alter table public.guest_media enable row level security;
revoke all on public.guest_media from public, anon, authenticated;
grant select (id, project_id, contribution_id, original_name, original_mime, original_bytes, state, preview_mime, preview_bytes, created_at)
  on public.guest_media to authenticated;
create policy guest_media_admin_read on public.guest_media for select to authenticated
  using (contribution_id is not null and public.is_project_admin(project_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values
  ('house-guest-originals','house-guest-originals',false,41943040,array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime']),
  ('house-guest-previews','house-guest-previews',false,12582912,array['image/webp','video/mp4']);

create policy guest_original_admin_read on storage.objects for select to authenticated using (
  bucket_id = 'house-guest-originals' and exists (
    select 1 from public.guest_media m where name = m.project_id::text || '/' || m.id::text || '/original'
      and m.contribution_id is not null and m.state in ('ready','original_only')
  )
);
create policy guest_preview_admin_read on storage.objects for select to authenticated using (
  bucket_id = 'house-guest-previews' and exists (
    select 1 from public.guest_media m where name = m.project_id::text || '/' || m.id::text || '/preview'
      and m.contribution_id is not null and m.state = 'ready'
  )
);

-- Service-side RPCs bind authorization to one reservation and never accept a Storage path.
create function public.reserve_guest_media(p_secret text, p_id uuid, p_batch uuid, p_name text, p_mime text, p_bytes integer)
returns table (project_id uuid, state text, may_sign boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  i public.visitor_invites;
  m public.guest_media;
  owner bytea := sha256(convert_to(p_secret, 'UTF8'));
begin
  if p_id is null or p_batch is null or char_length(btrim(coalesce(p_name, ''))) not between 1 and 200
    or p_mime is null or p_mime not in ('image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime')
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
    or (select coalesce(sum(case when o.state in ('reserved','invalid','deleting') then 41943040::bigint
                             else o.original_bytes::bigint + coalesce(o.preview_bytes, 0) end),0)
        from public.guest_media o where o.project_id = i.project_id) + 41943040 > 629145600
  then return; end if;
  insert into public.guest_media(id, project_id, invite_id, owner_hash, batch_id, original_name, original_mime, original_bytes)
    values (p_id, i.project_id, i.id, owner, p_batch, btrim(p_name), p_mime, p_bytes)
    on conflict (id) do nothing;
  if found then return query select i.project_id, 'reserved'::text, true; end if;
end;
$$;

create function public.claim_guest_media(p_secret text, p_id uuid, p_batch uuid, p_operation uuid)
returns table (project_id uuid, original_mime text, original_bytes integer, state text)
language plpgsql security definer set search_path = ''
as $$
declare
  i public.visitor_invites;
  m public.guest_media;
begin
  if p_operation is null then return; end if;
  select a.* into i from public.visitor_invites a where a.id = (select id from public.resolve_visitor(p_secret)) for update;
  if not found or not exists (select 1 from public.resolve_visitor(p_secret)) then return; end if;
  select o.* into m from public.guest_media o
    where o.id = p_id and o.batch_id = p_batch and o.invite_id = i.id
      and o.owner_hash = sha256(convert_to(p_secret, 'UTF8')) and o.contribution_id is null
      and o.expires_at > now() and o.state <> 'deleting'
    for update;
  if not found or (m.state = 'reserved' and m.operation_until > now()) then return; end if;
  if m.state = 'reserved' then
    update public.guest_media set operation_id = p_operation, operation_until = now() + interval '3 minutes' where id = m.id;
  end if;
  return query select m.project_id, m.original_mime, m.original_bytes, m.state;
end;
$$;

create function public.complete_guest_media(
  p_secret text, p_id uuid, p_operation uuid, p_state text, p_mime text, p_bytes integer
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  i public.visitor_invites;
begin
  select a.* into i from public.visitor_invites a where a.id = (select id from public.resolve_visitor(p_secret)) for update;
  if not found or not exists (select 1 from public.resolve_visitor(p_secret)) then return false; end if;
  if p_state not in ('reserved','ready','original_only','invalid') then return false; end if;
  update public.guest_media
    set state = p_state, preview_mime = p_mime, preview_bytes = p_bytes, operation_id = null, operation_until = null
    where id = p_id and invite_id = i.id and owner_hash = sha256(convert_to(p_secret, 'UTF8'))
      and operation_id = p_operation and state = 'reserved' and expires_at > now();
  return found;
end;
$$;

create function public.submit_visitor_contribution_with_media(
  p_secret text, p_id uuid, p_day_id uuid, p_date date, p_name text, p_message text, p_assets uuid[]
) returns text language plpgsql security definer set search_path = ''
as $$
declare
  i public.visitor_invites;
  proposed_date date := p_date;
  wanted integer := coalesce(cardinality(p_assets), 0);
  attached integer;
  owner bytea := sha256(convert_to(p_secret, 'UTF8'));
begin
  if p_id is null or char_length(coalesce(p_name, '')) > 120 or p_message is null or char_length(p_message) > 6000
    or wanted > 10 or (wanted = 0 and btrim(p_message) = '') then return 'invalid'; end if;
  select a.* into i from public.visitor_invites a where a.id = (select id from public.resolve_visitor(p_secret)) for update;
  if not found or not exists (select 1 from public.resolve_visitor(p_secret)) then return 'forbidden'; end if;
  if exists (select 1 from public.visitor_contributions c where c.id = p_id and c.invite_id = i.id) then return 'saved'; end if;
  if (select count(*) from public.visitor_contributions
        where invite_id = i.id and created_at > now() - interval '1 hour') >= 12 then return 'limited'; end if;

  if p_day_id is not null then
    if i.scope = 'upload' or (i.scope = 'day' and i.day_id <> p_day_id) then return 'forbidden'; end if;
    select d.day_date into proposed_date from public.journal_publications d
      where d.day_id = p_day_id and d.project_id = i.project_id;
    if not found then return 'invalid'; end if;
  end if;
  if proposed_date is null or proposed_date not between date '1900-01-01' and date '2200-12-31' then return 'invalid'; end if;

  perform 1 from public.guest_media m where m.id = any(p_assets) and m.batch_id = p_id and m.invite_id = i.id
    and m.owner_hash = owner and m.contribution_id is null and m.expires_at > now() and m.state in ('ready','original_only')
    for update;
  get diagnostics attached = row_count;
  if attached <> wanted then return 'invalid'; end if;
  insert into public.visitor_contributions(id, project_id, invite_id, day_id, contribution_date, author_name, message)
    values (p_id, i.project_id, i.id, p_day_id, proposed_date, btrim(coalesce(p_name, '')), btrim(p_message))
    on conflict (id) do nothing;
  if not found then return 'invalid'; end if;
  update public.guest_media set contribution_id = p_id where id = any(p_assets);
  return 'saved';
end;
$$;

create function public.read_visitor_guest_media(p_secret text, p_day_id uuid, p_asset uuid)
returns table (id uuid, project_id uuid, day_id uuid, preview_mime text)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.project_id, c.day_id, m.preview_mime
  from public.resolve_visitor(p_secret) i
  join public.visitor_contributions c on c.project_id = i.project_id
  join public.guest_media m on m.project_id = c.project_id and m.contribution_id = c.id
  join public.journal_publications d on d.project_id = c.project_id and d.day_id = c.day_id
  where c.status = 'approved' and m.state = 'ready'
    and (i.scope = 'project' or (i.scope = 'day' and i.day_id = c.day_id))
    and (p_day_id is null or c.day_id = p_day_id) and (p_asset is null or m.id = p_asset)
  order by m.created_at, m.id
  limit 100
$$;

create view public.approved_guest_media with (security_invoker = true) as
select m.id, m.project_id, c.day_id, m.preview_mime
from public.guest_media m
join public.visitor_contributions c on c.project_id = m.project_id and c.id = m.contribution_id
where c.status = 'approved' and m.state = 'ready';
revoke all on public.approved_guest_media from public, anon, authenticated;
grant select on public.approved_guest_media to authenticated;

create function public.claim_expired_guest_media(p_project uuid, p_operation uuid)
returns table (id uuid, project_id uuid)
language sql security definer set search_path = ''
as $$
  update public.guest_media m
    set state = 'deleting', operation_id = p_operation, operation_until = now() + interval '10 minutes'
    where m.id in (
      select a.id from public.guest_media a
      where a.contribution_id is null and a.expires_at <= now()
        and (a.operation_until is null or a.operation_until < now())
        and (p_project is null or a.project_id = p_project)
      order by a.expires_at, a.id limit 50 for update skip locked
    )
    returning m.id, m.project_id
$$;

create function public.complete_guest_media_cleanup(p_operation uuid, p_assets uuid[])
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  removed integer;
begin
  delete from public.guest_media
    where state = 'deleting' and operation_id = p_operation and contribution_id is null and id = any(p_assets);
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.reserve_guest_media(text,uuid,uuid,text,text,integer),
  public.claim_guest_media(text,uuid,uuid,uuid),
  public.complete_guest_media(text,uuid,uuid,text,text,integer),
  public.claim_expired_guest_media(uuid,uuid), public.complete_guest_media_cleanup(uuid,uuid[]),
  public.submit_visitor_contribution_with_media(text,uuid,uuid,date,text,text,uuid[]),
  public.read_visitor_guest_media(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.reserve_guest_media(text,uuid,uuid,text,text,integer),
  public.claim_guest_media(text,uuid,uuid,uuid),
  public.complete_guest_media(text,uuid,uuid,text,text,integer),
  public.claim_expired_guest_media(uuid,uuid), public.complete_guest_media_cleanup(uuid,uuid[]) to service_role;
grant execute on function public.submit_visitor_contribution_with_media(text,uuid,uuid,date,text,text,uuid[]),
  public.read_visitor_guest_media(text,uuid,uuid) to anon;

commit;

-- 20261206000700_inline_media.sql
begin;

create or replace function public.valid_journal_blocks(blocks jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(blocks) = 'array' then
    jsonb_array_length(blocks) <= 60 and not exists (
      select 1 from jsonb_array_elements(blocks) b
      where jsonb_typeof(b) <> 'object'
        or (b->>'kind' in ('text', 'heading', 'quote', 'image', 'gallery', 'video')) is not true
        or jsonb_typeof(b->'text') is distinct from 'string'
        or char_length(b->>'text') > 4000
        or case when b->>'kind' in ('image', 'gallery', 'video') then
          case when jsonb_typeof(b->'mediaIds') = 'array' then
            jsonb_array_length(b->'mediaIds') > case when b->>'kind' = 'gallery' then 12 else 1 end
            or exists (select 1 from jsonb_array_elements_text(b->'mediaIds') value
                       where value is null or value !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
          else true end
        else b ? 'mediaIds' end
    ) else false end
$$;

create function public.ensure_inline_media_is_shared() returns trigger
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
        (block->>'kind' <> 'video' and exists (
          select 1 from public.project_media m where m.project_id = new.project_id and m.day_id = new.day_id
            and m.id = asset and m.status = 'ready' and m.is_published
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
revoke all on function public.ensure_inline_media_is_shared() from public, anon, authenticated;
create trigger journal_inline_media_guard before insert or update on public.journal_publications
  for each row execute function public.ensure_inline_media_is_shared();

commit;

-- 20261206000800_photo_annotations.sql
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

-- 20261206000900_helpers.sql
begin;
create table public.helpers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  contact text not null default '' check (char_length(contact) <= 500),
  notes text not null default '' check (char_length(notes) <= 3000),
  skills text not null default '' check (char_length(skills) <= 1000),
  portrait_id uuid,
  created_at timestamptz not null default now(),
  unique (project_id, id)
);
create unique index if not exists project_media_project_id_id_key on public.project_media(project_id, id);
alter table public.helpers add constraint helper_portrait_project_fk foreign key (project_id, portrait_id)
  references public.project_media(project_id, id) on delete set null (portrait_id);
create index helpers_project_name_idx on public.helpers(project_id, name, id);

create table public.helper_work (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  helper_id uuid not null,
  day_id uuid not null,
  minutes smallint not null check (minutes between 1 and 1440),
  activity text not null default '' check (char_length(activity) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (project_id, helper_id) references public.helpers(project_id, id) on delete restrict,
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade,
  unique (project_id, helper_id, day_id)
);
create index helper_work_day_idx on public.helper_work(project_id, day_id);

create table public.helper_visibility (
  project_id uuid primary key references public.projects(id) on delete cascade,
  share_totals boolean not null default false
);

alter table public.helpers enable row level security;
alter table public.helper_work enable row level security;
alter table public.helper_visibility enable row level security;
revoke all on public.helpers, public.helper_work, public.helper_visibility from public, anon, authenticated;
grant select, delete on public.helpers, public.helper_work to authenticated;
grant insert (project_id, name, contact, notes, skills, portrait_id), update (name, contact, notes, skills, portrait_id)
  on public.helpers to authenticated;
grant insert (project_id, helper_id, day_id, minutes, activity), update (minutes, activity)
  on public.helper_work to authenticated;
grant select on public.helper_visibility to authenticated;
grant insert (project_id, share_totals), update (share_totals) on public.helper_visibility to authenticated;
create policy helpers_admin on public.helpers to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy helper_work_admin on public.helper_work to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy helper_visibility_admin on public.helper_visibility to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

create view public.helper_work_report with (security_invoker = true) as
select w.id, w.project_id, w.helper_id, h.name as helper_name, w.day_id, d.day_date, d.title as day_title,
  d.phase, d.trade, w.minutes, w.activity
from public.helper_work w
join public.helpers h on h.project_id = w.project_id and h.id = w.helper_id
join public.journal_days d on d.project_id = w.project_id and d.id = w.day_id;
revoke all on public.helper_work_report from public, anon, authenticated;
grant select on public.helper_work_report to authenticated;

create function public.admin_helper_totals(p_project uuid) returns table (helper_count integer, minutes bigint)
language sql stable set search_path = ''
as $$
  select count(distinct helper_id)::integer, coalesce(sum(w.minutes),0)
  from public.helper_work w where w.project_id = p_project and public.is_project_admin(p_project)
$$;
revoke all on function public.admin_helper_totals(uuid) from public, anon, authenticated;
grant execute on function public.admin_helper_totals(uuid) to authenticated;

create function public.visitor_helper_totals(p_secret text) returns table (helper_count integer, minutes bigint)
language sql stable security definer set search_path = ''
as $$
  select totals.helper_count, totals.minutes
  from public.resolve_visitor(p_secret) i
  join public.helper_visibility v on v.project_id = i.project_id and v.share_totals
  cross join lateral (
    select count(distinct w.helper_id)::integer as helper_count, coalesce(sum(w.minutes),0) as minutes
    from public.helper_work w
    join public.journal_publications d on d.project_id = w.project_id and d.day_id = w.day_id
    where w.project_id = i.project_id
  ) totals
  where i.scope = 'project'
$$;
revoke all on function public.visitor_helper_totals(text) from public, anon, authenticated;
grant execute on function public.visitor_helper_totals(text) to anon;
commit;

-- 20261206001000_contacts.sql
begin;
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  company text not null check (char_length(btrim(company)) between 1 and 160),
  person text not null default '' check (char_length(person) <= 120),
  trade text not null default '' check (char_length(trade) <= 120),
  phone text not null default '' check (char_length(phone) <= 60),
  mobile text not null default '' check (char_length(mobile) <= 60),
  email text not null default '' check (char_length(email) <= 254),
  address text not null default '' check (char_length(address) <= 700),
  website text not null default '' check (char_length(website) <= 2048),
  notes text not null default '' check (char_length(notes) <= 4000),
  search_text text generated always as (lower(company || ' ' || person || ' ' || trade || ' ' || email || ' ' || phone || ' ' || mobile)) stored,
  created_at timestamptz not null default now(),
  unique (project_id, id)
);
create index contacts_project_idx on public.contacts(project_id, trade, company);
alter table public.contacts enable row level security;
revoke all on public.contacts from public, anon, authenticated;
grant select, delete on public.contacts to authenticated;
grant insert (project_id, company, person, trade, phone, mobile, email, address, website, notes),
  update (company, person, trade, phone, mobile, email, address, website, notes) on public.contacts to authenticated;
create policy contacts_admin on public.contacts to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
commit;

-- 20261206001100_budget.sql
begin;
create table public.budget_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  limit_cents bigint not null check (limit_cents between 0 and 900000000000)
);
create table public.budget_positions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  trade text not null default '' check (char_length(trade) <= 120),
  category text not null default '' check (char_length(category) <= 120),
  din_group text not null default '' check (din_group = '' or din_group ~ '^[0-9]{3}$'),
  planned_cents bigint not null check (planned_cents between 0 and 900000000000),
  contact_id uuid,
  day_id uuid,
  created_at timestamptz not null default now(),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete set null (contact_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id),
  unique (project_id, id)
);
create index budget_positions_project_idx on public.budget_positions(project_id, trade, category);
create table public.budget_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  position_id uuid not null,
  parent_id uuid,
  kind text not null check (kind in ('offer','order','variation','invoice','payment')),
  reference text not null check (char_length(btrim(reference)) between 1 and 160),
  entry_date date not null check (entry_date between date '1900-01-01' and date '2200-12-31'),
  due_date date check (due_date between date '1900-01-01' and date '2200-12-31'),
  amount_cents bigint not null check (amount_cents between -900000000000 and 900000000000
    and ((kind = 'variation' and amount_cents <> 0) or (kind <> 'variation' and amount_cents > 0))),
  created_at timestamptz not null default now(),
  unique (project_id, position_id, id),
  foreign key (project_id, position_id) references public.budget_positions(project_id, id) on delete restrict,
  foreign key (project_id, position_id, parent_id) references public.budget_entries(project_id, position_id, id) on delete restrict,
  check (due_date is null or kind = 'invoice'),
  check ((kind in ('variation','payment') and parent_id is not null) or kind = 'invoice'
    or (kind in ('offer','order') and parent_id is null))
);
create index budget_entries_position_idx on public.budget_entries(project_id, position_id, entry_date desc);
create index budget_entries_parent_idx on public.budget_entries(project_id, parent_id) where parent_id is not null;
create unique index budget_invoice_reference_idx on public.budget_entries(project_id, position_id, lower(btrim(reference))) where kind = 'invoice';

create function public.check_budget_parent_and_payments() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  parent public.budget_entries;
  used bigint;
begin
  if new.parent_id is not null then
    select * into parent from public.budget_entries
      where project_id = new.project_id and position_id = new.position_id and id = new.parent_id for update;
    if not found or (new.kind = 'payment' and parent.kind <> 'invoice')
      or (new.kind in ('variation','invoice') and parent.kind <> 'order') then
      raise exception using errcode = '23503', message = 'Invalid parent entry';
    end if;
  end if;
  if new.kind = 'payment' then
    select coalesce(sum(amount_cents), 0) into used from public.budget_entries
      where project_id = new.project_id and parent_id = new.parent_id and kind = 'payment' and id <> new.id;
    if used + new.amount_cents > parent.amount_cents then
      raise exception using errcode = '23514', message = 'Payments exceed invoice amount';
    end if;
  end if;
  if new.kind = 'invoice' then
    select coalesce(sum(amount_cents), 0) into used from public.budget_entries
      where project_id = new.project_id and parent_id = new.id and kind = 'payment';
    if used > new.amount_cents then
      raise exception using errcode = '23514', message = 'Invoice is below recorded payments';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_budget_parent_and_payments() from public, anon, authenticated;
create trigger budget_entry_guard before insert or update on public.budget_entries
  for each row execute function public.check_budget_parent_and_payments();

alter table public.budget_settings enable row level security;
alter table public.budget_positions enable row level security;
alter table public.budget_entries enable row level security;
revoke all on public.budget_settings, public.budget_positions, public.budget_entries from public, anon, authenticated;
grant select on public.budget_settings, public.budget_positions, public.budget_entries to authenticated;
grant delete on public.budget_positions, public.budget_entries to authenticated;
grant insert (project_id, limit_cents), update (limit_cents) on public.budget_settings to authenticated;
grant insert (project_id, title, trade, category, din_group, planned_cents, contact_id, day_id),
  update (title, trade, category, din_group, planned_cents, contact_id, day_id) on public.budget_positions to authenticated;
grant insert (project_id, position_id, parent_id, kind, reference, entry_date, due_date, amount_cents),
  update (reference, entry_date, due_date, amount_cents) on public.budget_entries to authenticated;
create policy budget_settings_admin on public.budget_settings to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy budget_positions_admin on public.budget_positions to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy budget_entries_admin on public.budget_entries to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

create view public.budget_summary with (security_invoker = true) as
with totals as (
  select project_id, position_id,
    coalesce(sum(amount_cents) filter (where kind = 'offer'), 0) as offered_cents,
    coalesce(sum(amount_cents) filter (where kind in ('order','variation')), 0) as committed_cents,
    count(*) filter (where kind = 'order') as orders,
    coalesce(sum(amount_cents) filter (where kind = 'invoice'), 0) as billed_cents,
    coalesce(sum(amount_cents) filter (where kind = 'payment'), 0) as paid_cents
  from public.budget_entries group by project_id, position_id
)
select p.id, p.project_id, p.title, p.trade, p.category, p.din_group, p.planned_cents, p.contact_id, p.day_id,
  coalesce(t.offered_cents, 0) as offered_cents, greatest(t.committed_cents, 0) as committed_cents,
  coalesce(t.billed_cents, 0) as billed_cents, coalesce(t.paid_cents, 0) as paid_cents,
  coalesce(t.billed_cents - t.paid_cents, 0) as open_cents,
  greatest(case when coalesce(t.orders, 0) = 0 then p.planned_cents else greatest(t.committed_cents, 0) end,
    coalesce(t.billed_cents, 0)) as forecast_cents
from public.budget_positions p
left join totals t on t.project_id = p.project_id and t.position_id = p.id;

create view public.budget_invoice_status with (security_invoker = true) as
select i.id, i.project_id, i.position_id, i.reference, i.due_date, i.amount_cents,
  coalesce(sum(p.amount_cents),0) as paid_cents, i.amount_cents - coalesce(sum(p.amount_cents),0) as open_cents
from public.budget_entries i
left join public.budget_entries p on p.project_id = i.project_id and p.parent_id = i.id and p.kind = 'payment'
where i.kind = 'invoice' group by i.id;
revoke all on public.budget_summary, public.budget_invoice_status from public, anon, authenticated;
grant select on public.budget_summary, public.budget_invoice_status to authenticated;

create function public.admin_budget_totals(p_project uuid)
returns table (planned bigint, committed bigint, paid bigint, outstanding bigint, forecast bigint, limit_cents bigint)
language sql stable set search_path = ''
as $$
  select coalesce(sum(s.planned_cents),0), coalesce(sum(s.committed_cents),0), coalesce(sum(s.paid_cents),0),
    coalesce(sum(s.open_cents),0), coalesce(sum(s.forecast_cents),0), b.limit_cents
  from public.budget_summary s
  full join public.budget_settings b on b.project_id = s.project_id
  where coalesce(s.project_id, b.project_id) = p_project and public.is_project_admin(p_project)
  group by b.limit_cents
$$;
revoke all on function public.admin_budget_totals(uuid) from public, anon, authenticated;
grant execute on function public.admin_budget_totals(uuid) to authenticated;
commit;

-- 20261206001200_documents.sql
begin;
create table public.project_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  contact_id uuid,
  position_id uuid,
  entry_id uuid,
  original_name text not null check (char_length(btrim(original_name)) between 1 and 200),
  mime text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  bytes integer not null check (bytes between 1 and 12582912),
  state text not null default 'pending' check (state in ('pending','ready')),
  created_at timestamptz not null default now(),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete restrict,
  foreign key (project_id, position_id) references public.budget_positions(project_id, id) on delete restrict,
  foreign key (project_id, position_id, entry_id) references public.budget_entries(project_id, position_id, id) on delete restrict,
  check (num_nonnulls(contact_id, position_id) = 1),
  check (entry_id is null or position_id is not null)
);
create index project_documents_contact_idx on public.project_documents(project_id, contact_id);
create index project_documents_position_idx on public.project_documents(project_id, position_id, entry_id);

alter table public.project_documents enable row level security;
revoke all on public.project_documents from public, anon, authenticated;
grant select, delete on public.project_documents to authenticated;
grant insert (id, project_id, contact_id, position_id, entry_id, original_name, mime, bytes),
  update (state) on public.project_documents to authenticated;
create policy project_documents_admin on public.project_documents to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('house-documents','house-documents',false,12582912,array['application/pdf','image/jpeg','image/png']);

create policy project_document_storage_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'house-documents' and exists (
    select 1 from public.project_documents d where name = d.project_id::text || '/' || d.id::text || '/document' and d.state = 'pending'
  )
);
create policy project_document_storage_read on storage.objects for select to authenticated using (
  bucket_id = 'house-documents' and exists (
    select 1 from public.project_documents d where name = d.project_id::text || '/' || d.id::text || '/document'
  )
);
create policy project_document_storage_delete on storage.objects for delete to authenticated using (
  bucket_id = 'house-documents' and exists (
    select 1 from public.project_documents d where name = d.project_id::text || '/' || d.id::text || '/document'
  )
);
commit;

-- 20261206001300_meetings_and_schedule.sql
begin;
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  meeting_date date not null check (meeting_date between date '1900-01-01' and date '2200-12-31'),
  meeting_time time,
  participants text not null default '' check (char_length(participants) <= 1500),
  company text not null default '' check (char_length(company) <= 160),
  trade text not null default '' check (char_length(trade) <= 120),
  notes text not null default '' check (char_length(notes) <= 25000),
  sketch jsonb not null default '[]'::jsonb check (jsonb_typeof(sketch) = 'array' and octet_length(sketch::text) <= 500000),
  sketch_version integer not null default 1,
  background_id uuid,
  created_at timestamptz not null default now(),
  unique (project_id, id)
);
create index meetings_project_idx on public.meetings(project_id, meeting_date desc, id);
create table public.meeting_contacts (
  project_id uuid not null,
  meeting_id uuid not null,
  contact_id uuid not null,
  foreign key (project_id, meeting_id) references public.meetings(project_id, id) on delete cascade,
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete cascade,
  primary key (project_id, meeting_id, contact_id)
);
create index meeting_contacts_contact_idx on public.meeting_contacts(project_id, contact_id);

alter table public.meetings enable row level security;
alter table public.meeting_contacts enable row level security;
revoke all on public.meetings, public.meeting_contacts from public, anon, authenticated;
grant select, delete on public.meetings to authenticated;
grant insert (project_id, title, meeting_date), update (sketch, notes, background_id) on public.meetings to authenticated;
grant select on public.meeting_contacts to authenticated;
create policy meetings_admin on public.meetings to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy meeting_contacts_admin on public.meeting_contacts for select to authenticated using (public.is_project_admin(project_id));

create function public.save_meeting_detail(
  p_project uuid, p_id uuid, p_title text, p_date date, p_time time, p_company text, p_trade text, p_participants text, p_contacts uuid[]
) returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) or cardinality(p_contacts) > 30 then return false; end if;
  update public.meetings set title = p_title, meeting_date = p_date, meeting_time = p_time,
    company = p_company, trade = p_trade, participants = p_participants
    where project_id = p_project and id = p_id;
  if not found then return false; end if;
  delete from public.meeting_contacts where project_id = p_project and meeting_id = p_id;
  insert into public.meeting_contacts(project_id, meeting_id, contact_id)
    select distinct p_project, p_id, contact from unnest(p_contacts) contact;
  return true;
end;
$$;
revoke all on function public.save_meeting_detail(uuid,uuid,text,date,time,text,text,text,uuid[]) from public, anon, authenticated;
grant execute on function public.save_meeting_detail(uuid,uuid,text,date,time,text,text,text,uuid[]) to authenticated;

create function public.update_meeting_sketch_version() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.sketch_version := old.sketch_version + 1;
  return new;
end;
$$;
revoke all on function public.update_meeting_sketch_version() from public, anon, authenticated;
create trigger meeting_sketch_version before update of sketch, notes, background_id on public.meetings
  for each row execute function public.update_meeting_sketch_version();

alter table public.project_documents add column meeting_id uuid;
alter table public.project_documents add constraint project_document_meeting_fk
  foreign key (project_id, meeting_id) references public.meetings(project_id, id) on delete restrict;
alter table public.project_documents drop constraint project_documents_check;
alter table public.project_documents add constraint project_document_owner_check
  check (num_nonnulls(contact_id, position_id, meeting_id) = 1);
alter table public.project_documents drop constraint project_documents_mime_check;
alter table public.project_documents add constraint project_document_mime_check check (
  mime in ('application/pdf','image/jpeg','image/png') or
  (meeting_id is not null and mime in ('audio/mp4','audio/webm','audio/ogg','audio/mpeg'))
);
alter table public.project_documents add constraint meeting_document_unique unique (project_id, meeting_id, id);
alter table public.meetings add constraint meeting_background_fk
  foreign key (project_id, id, background_id) references public.project_documents(project_id, meeting_id, id) on delete set null (background_id);
create index project_documents_meeting_idx on public.project_documents(project_id, meeting_id);
grant insert (meeting_id) on public.project_documents to authenticated;
update storage.buckets set allowed_mime_types = array['application/pdf','image/jpeg','image/png','audio/mp4','audio/webm','audio/ogg','audio/mpeg']
  where id = 'house-documents';

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  section text not null default '' check (char_length(section) <= 120),
  trade text not null default '' check (char_length(trade) <= 120),
  start_date date not null check (start_date between date '1900-01-01' and date '2200-12-31'),
  end_date date not null check (end_date between start_date and date '2200-12-31'),
  actual_start date,
  actual_end date,
  progress smallint not null default 0 check (progress between 0 and 100),
  state text not null default 'open' check (state in ('open','doing','blocked','done')),
  contact_id uuid,
  meeting_id uuid,
  day_id uuid,
  predecessor_id uuid,
  milestone boolean not null default false,
  share_milestone boolean not null default false,
  created_at timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete set null (contact_id),
  foreign key (project_id, meeting_id) references public.meetings(project_id, id) on delete set null (meeting_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id),
  foreign key (project_id, predecessor_id) references public.project_tasks(project_id, id) on delete set null (predecessor_id),
  check (actual_start is null or actual_end is null or actual_end >= actual_start),
  check (not share_milestone or milestone)
);
create index project_tasks_date_idx on public.project_tasks(project_id, start_date, end_date);
create index project_tasks_meeting_idx on public.project_tasks(project_id, meeting_id);
create index project_tasks_dependency_idx on public.project_tasks(project_id, predecessor_id);
alter table public.project_tasks enable row level security;
revoke all on public.project_tasks from public, anon, authenticated;
grant select, delete on public.project_tasks to authenticated;
grant insert (project_id, title, description, section, trade, start_date, end_date, actual_start, actual_end, progress, state, contact_id, meeting_id, day_id, predecessor_id, milestone, share_milestone),
  update (title, description, section, trade, start_date, end_date, actual_start, actual_end, progress, state, contact_id, meeting_id, day_id, predecessor_id, milestone, share_milestone)
on public.project_tasks to authenticated;
create policy project_tasks_admin on public.project_tasks to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

create function public.validate_task_dependency() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.predecessor_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 709));
  if exists (
    with recursive parents(id, predecessor_id) as (
      select t.id, t.predecessor_id from public.project_tasks t
      where t.project_id = new.project_id and t.id = new.predecessor_id
      union
      select t.id, t.predecessor_id from public.project_tasks t
      join parents p on p.predecessor_id = t.id where t.project_id = new.project_id
    ) select 1 from parents where id = new.id
  ) or new.predecessor_id = new.id then
    raise exception using errcode = '23514', message = 'Circular task dependency';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_task_dependency() from public, anon, authenticated;
create trigger task_dependency_guard before insert or update of predecessor_id on public.project_tasks
  for each row execute function public.validate_task_dependency();

alter table public.project_milestones add column task_id uuid unique references public.project_tasks(id) on delete cascade;
create function public.sync_task_milestone() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not new.milestone then
    delete from public.project_milestones where task_id = new.id;
  else
    insert into public.project_milestones(project_id, title, milestone_date, is_published, task_id)
      values (new.project_id, new.title, new.end_date, new.share_milestone, new.id)
      on conflict (task_id) do update set title = excluded.title, milestone_date = excluded.milestone_date, is_published = excluded.is_published;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_task_milestone() from public, anon, authenticated;
create trigger task_milestone after insert or update of title, end_date, milestone, share_milestone on public.project_tasks
  for each row execute function public.sync_task_milestone();

commit;

-- 20261206001400_defects.sql
begin;
create table public.defects (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 12000),
  reported_date date not null check (reported_date between date '1900-01-01' and date '2200-12-31'),
  due_date date check (due_date between date '1900-01-01' and date '2200-12-31'),
  closed_date date check (closed_date >= reported_date),
  trade text not null default '' check (char_length(trade) <= 120),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  state text not null default 'open' check (state in ('open','reported','working','fixed','accepted')),
  contact_id uuid,
  task_id uuid,
  day_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete set null (contact_id),
  foreign key (project_id, task_id) references public.project_tasks(project_id, id) on delete set null (task_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id)
);
create index defects_project_due_idx on public.defects(project_id, state, due_date);
create index defects_task_idx on public.defects(project_id, task_id);
create table public.defect_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  defect_id uuid not null,
  state text not null,
  priority text not null,
  due_date date,
  changed_by uuid,
  created_at timestamptz not null default now(),
  foreign key (project_id, defect_id) references public.defects(project_id, id) on delete cascade
);
create index defect_history_idx on public.defect_history(project_id, defect_id, created_at desc);

create table public.defect_photos (
  project_id uuid not null,
  defect_id uuid not null,
  photo_id uuid not null,
  stage text not null check (stage in ('before','after')),
  created_at timestamptz not null default now(),
  primary key (project_id, defect_id, photo_id),
  foreign key (project_id, defect_id) references public.defects(project_id, id) on delete cascade,
  foreign key (project_id, photo_id) references public.project_media(project_id, id) on delete restrict
);
create index defect_photos_media_idx on public.defect_photos(project_id, photo_id);

alter table public.defects enable row level security;
alter table public.defect_history enable row level security;
alter table public.defect_photos enable row level security;
revoke all on public.defects, public.defect_history, public.defect_photos from public, anon, authenticated;
grant select on public.defects, public.defect_history, public.defect_photos to authenticated;
grant delete on public.defects, public.defect_photos to authenticated;
grant insert (project_id, title, description, reported_date, due_date, closed_date, trade, priority, state, contact_id, task_id, day_id),
  update (title, description, reported_date, due_date, closed_date, trade, priority, state, contact_id, task_id, day_id)
on public.defects to authenticated;
grant insert (project_id, defect_id, photo_id, stage), update(stage) on public.defect_photos to authenticated;
create policy defects_admin on public.defects to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy defect_history_admin on public.defect_history for select to authenticated using (public.is_project_admin(project_id));
create policy defect_photos_admin on public.defect_photos to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

create function public.set_defect_lifecycle() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.state = 'accepted' then
    new.closed_date := coalesce(new.closed_date, greatest(new.reported_date, (now() at time zone 'Europe/Berlin')::date));
  elsif new.state <> 'fixed' then
    new.closed_date := null;
  end if;
  return new;
end;
$$;
create trigger defect_lifecycle before insert or update on public.defects for each row execute function public.set_defect_lifecycle();

create function public.append_defect_history() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or (new.state, new.priority, new.due_date) is distinct from (old.state, old.priority, old.due_date) then
    insert into public.defect_history(project_id, defect_id, state, priority, due_date, changed_by)
    values (new.project_id, new.id, new.state, new.priority, new.due_date, auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function public.set_defect_lifecycle(), public.append_defect_history() from public, anon, authenticated;
create trigger defect_audit after insert or update on public.defects for each row execute function public.append_defect_history();

create function public.ensure_private_defect_photo() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.project_media m where m.project_id = new.project_id and m.id = new.photo_id
    and m.status = 'ready' and not m.is_published for update;
  if not found then raise exception using errcode = '23514', message = 'Defect photo must be private'; end if;
  return new;
end;
$$;
create function public.keep_defect_photo_private() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.is_published and exists (
    select 1 from public.defect_photos p where p.project_id = new.project_id and p.photo_id = new.id
  ) then raise exception using errcode = '23514', message = 'Remove the defect association before publishing'; end if;
  return new;
end;
$$;
revoke all on function public.ensure_private_defect_photo(), public.keep_defect_photo_private() from public, anon, authenticated;
create trigger defect_photo_guard before insert on public.defect_photos for each row execute function public.ensure_private_defect_photo();
create trigger project_media_defect_guard before update of is_published on public.project_media for each row execute function public.keep_defect_photo_private();

commit;

-- 20261206001500_weather_and_assistant.sql
begin;
create table public.project_weather_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  latitude numeric(8,5) not null check (latitude between -90 and 90),
  longitude numeric(8,5) not null check (longitude between -180 and 180),
  provider_enabled boolean not null default false
);
create table public.day_weather (
  project_id uuid not null,
  day_id uuid not null,
  weather_date date not null,
  source text not null check (source in ('manual','open-meteo-archive','open-meteo-forecast')),
  condition text not null check (char_length(btrim(condition)) between 1 and 120),
  temperature numeric(5,1) check (temperature between -100 and 100),
  precipitation numeric(7,1) check (precipitation between 0 and 9999),
  wind_speed numeric(6,1) check (wind_speed between 0 and 999),
  updated_at timestamptz not null default now(),
  primary key (project_id, day_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade
);
alter table public.project_weather_settings enable row level security;
alter table public.day_weather enable row level security;
revoke all on public.project_weather_settings, public.day_weather from public, anon, authenticated;
grant select on public.project_weather_settings, public.day_weather to authenticated;
grant insert (project_id, latitude, longitude, provider_enabled), update (latitude, longitude, provider_enabled)
  on public.project_weather_settings to authenticated;
create policy weather_settings_admin on public.project_weather_settings to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy day_weather_admin on public.day_weather for select to authenticated using (public.is_project_admin(project_id));

create function public.save_day_weather(
  p_project uuid, p_day uuid, p_version integer, p_condition text, p_temperature numeric, p_precipitation numeric, p_wind numeric, p_source text, p_summary text
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  target date;
begin
  if not public.is_project_admin(p_project) then return false; end if;
  update public.journal_days set weather = p_summary where project_id = p_project and id = p_day and version = p_version returning day_date into target;
  if not found then return false; end if;
  insert into public.day_weather(project_id, day_id, weather_date, source, condition, temperature, precipitation, wind_speed)
    values (p_project, p_day, target, p_source, p_condition, p_temperature, p_precipitation, p_wind)
  on conflict (project_id, day_id) do update set weather_date = excluded.weather_date,
    source = excluded.source, condition = excluded.condition, temperature = excluded.temperature, precipitation = excluded.precipitation,
    wind_speed = excluded.wind_speed, updated_at = now();
  return true;
end;
$$;
revoke all on function public.save_day_weather(uuid,uuid,integer,text,numeric,numeric,numeric,text,text) from public, anon, authenticated;
grant execute on function public.save_day_weather(uuid,uuid,integer,text,numeric,numeric,numeric,text,text) to authenticated;

create table public.assistant_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index assistant_requests_window_idx on public.assistant_requests(project_id, created_at);
alter table public.assistant_requests enable row level security;
revoke all on public.assistant_requests from public, anon, authenticated;

create function public.reserve_assistant_request(p_project uuid, p_limit integer)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) or p_limit is null or p_limit < 1 or p_limit > 20 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_project::text, 810));
  delete from public.assistant_requests where project_id = p_project and created_at < now() - interval '24 hours';
  if (select count(*) from public.assistant_requests where project_id = p_project) >= p_limit
     or exists (select 1 from public.assistant_requests where project_id = p_project and created_at > now() - interval '15 seconds')
  then return false; end if;
  insert into public.assistant_requests(project_id) values (p_project);
  return true;
end;
$$;
revoke all on function public.reserve_assistant_request(uuid,integer) from public, anon, authenticated;
grant execute on function public.reserve_assistant_request(uuid,integer) to authenticated;
commit;

-- 20261206001600_gallery_and_storage_usage.sql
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

-- 20261206001700_icloud_archive.sql
begin;

create table public.archive_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  storage_budget_mb integer not null default 750 check (storage_budget_mb between 64 and 50000),
  photo_quality smallint not null default 82 check (photo_quality between 55 and 95),
  photo_limit_mb smallint not null default 12 check (photo_limit_mb between 1 and 12),
  video_limit_mb smallint not null default 40 check (video_limit_mb between 1 and 48),
  retention_days smallint not null default 30 check (retention_days between 7 and 365)
);

create table public.archive_clients (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  secret_hash bytea not null unique check (octet_length(secret_hash) = 32),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  seen_at timestamptz,
  synced_at timestamptz,
  unique (project_id, id)
);
create index archive_clients_project_idx on public.archive_clients(project_id, created_at desc);

create table public.archive_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  source_kind text not null check (source_kind in ('photo','guest','document')),
  source_id uuid not null,
  original_name text not null,
  original_mime text not null,
  original_bytes integer not null check (original_bytes > 0),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  eligible boolean not null default true,
  state text not null default 'queued' check (state in ('queued','transferring','verified','confirmed','error')),
  storage_state text not null default 'online' check (storage_state in ('online','removing','archive_only','restoring')),
  copy_path text check (char_length(copy_path) <= 900),
  proposed_path text check (char_length(proposed_path) <= 900),
  cloud_indicator text check (cloud_indicator in ('uploaded','waiting','unknown','error')),
  client_id uuid,
  lease_id uuid,
  lease_until timestamptz,
  attempt_count integer not null default 0,
  retry_at timestamptz,
  error_code text check (error_code in ('download','checksum','disk','conflict','storage')),
  verified_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid,
  maintenance_id uuid,
  maintenance_until timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, source_kind, source_id),
  foreign key (project_id, client_id) references public.archive_clients(project_id, id),
  check (state not in ('verified','confirmed') or (sha256 is not null and copy_path is not null and verified_at is not null)),
  check (state <> 'confirmed' or (confirmed_at is not null and confirmed_by is not null)),
  check (storage_state = 'online' or state = 'confirmed')
);
create index archive_queue_idx on public.archive_assets(project_id, eligible, state, created_at, id);
create index archive_checksum_idx on public.archive_assets(project_id, sha256) where sha256 is not null;

alter table public.archive_settings enable row level security;
alter table public.archive_clients enable row level security;
alter table public.archive_assets enable row level security;
revoke all on public.archive_settings, public.archive_clients, public.archive_assets from public, anon, authenticated;
grant select on public.archive_settings to authenticated;
grant insert (project_id, storage_budget_mb, photo_quality, photo_limit_mb, video_limit_mb, retention_days),
  update (storage_budget_mb, photo_quality, photo_limit_mb, video_limit_mb, retention_days)
  on public.archive_settings to authenticated;
grant select (id, project_id, name, created_at, revoked_at, seen_at, synced_at) on public.archive_clients to authenticated;
grant insert (project_id, name, secret_hash), update (revoked_at) on public.archive_clients to authenticated;
grant select (id, project_id, source_kind, source_id, original_name, original_mime, original_bytes, sha256, eligible, state,
  storage_state, copy_path, cloud_indicator, attempt_count, error_code, verified_at, confirmed_at, created_at) on public.archive_assets to authenticated;
create policy archive_settings_admin on public.archive_settings to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy archive_client_admin on public.archive_clients to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy archive_assets_admin on public.archive_assets for select to authenticated using (public.is_project_admin(project_id));

create function public.lock_revoked_archive_client() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.revoked_at is not null then new.revoked_at := old.revoked_at; end if;
  return new;
end;
$$;
revoke all on function public.lock_revoked_archive_client() from public, anon, authenticated;
create trigger archive_client_revoke before update of revoked_at on public.archive_clients
  for each row execute function public.lock_revoked_archive_client();

-- Internal projection. The queue retains its copy path even when a day is renamed or reassigned.
create view public.archive_source_catalog as
select m.project_id, 'photo'::text as source_kind, m.id as source_id, m.original_name, m.original_mime,
  m.original_bytes, d.day_date, d.title as day_title,
  case when exists (select 1 from public.defect_photos f where f.project_id = m.project_id and f.photo_id = m.id)
    then 'defect' else 'day' end as context,
  m.status in ('ready','original_only') as eligible, m.preview_bytes is not null as has_preview
from public.project_media m left join public.journal_days d on d.project_id = m.project_id and d.id = m.day_id
union all
select m.project_id, 'guest', m.id, m.original_name, m.original_mime, m.original_bytes,
  coalesce(d.day_date, c.contribution_date), d.title, 'day',
  coalesce(c.status = 'approved', false) and m.state = 'ready', m.preview_bytes is not null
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
revoke all on public.archive_source_catalog from public, anon, authenticated;

create function public.refresh_archive_asset(p_project uuid, p_kind text, p_source uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  item public.archive_source_catalog;
begin
  select * into item from public.archive_source_catalog
  where project_id = p_project and source_kind = p_kind and source_id = p_source;
  if found and item.eligible then
    insert into public.archive_assets(project_id, source_kind, source_id, original_name, original_mime, original_bytes)
      values(item.project_id, item.source_kind, item.source_id, item.original_name, item.original_mime, item.original_bytes)
      on conflict (project_id, source_kind, source_id) do update set eligible = true;
  else
    update public.archive_assets
      set eligible = false,
          state = case when state = 'transferring' then 'queued' else state end,
          lease_id = null, lease_until = null, proposed_path = null
      where project_id = p_project and source_kind = p_kind and source_id = p_source;
  end if;
end;
$$;

create function public.update_archive_queue_from_source() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_archive_asset(old.project_id, tg_argv[0], old.id);
    return old;
  end if;
  perform public.refresh_archive_asset(new.project_id, tg_argv[0], new.id);
  return new;
end;
$$;
create trigger archive_photo_changed after insert or update of status or delete on public.project_media
  for each row execute function public.update_archive_queue_from_source('photo');
create trigger archive_document_changed after insert or update of state or delete on public.project_documents
  for each row execute function public.update_archive_queue_from_source('document');
create trigger archive_guest_changed after insert or update of state, contribution_id or delete on public.guest_media
  for each row execute function public.update_archive_queue_from_source('guest');

create function public.update_archive_queue_from_review() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  source uuid;
begin
  for source in select id from public.guest_media where project_id = new.project_id and contribution_id = new.id
  loop
    perform public.refresh_archive_asset(new.project_id, 'guest', source);
  end loop;
  return new;
end;
$$;
create trigger archive_review_changed after update of status on public.visitor_contributions
  for each row when (old.status is distinct from new.status) execute function public.update_archive_queue_from_review();

insert into public.archive_assets(project_id, source_kind, source_id, original_name, original_mime, original_bytes)
select project_id, source_kind, source_id, original_name, original_mime, original_bytes from public.archive_source_catalog where eligible;

create function public.archive_authorize(p_secret text)
returns setof public.archive_clients language sql stable security definer set search_path = ''
as $$
  select c.* from public.archive_clients c
  where p_secret ~ '^[A-Za-z0-9_-]{43}$' and c.secret_hash = sha256(convert_to(p_secret, 'UTF8')) and revoked_at is null
$$;

create function public.archive_claim(p_secret text)
returns table (authorized boolean, id uuid, lease uuid, project_id uuid, source_kind text, source_id uuid,
  original_name text, original_mime text, original_bytes integer, sha256 text, day_date date, day_title text, context text, proposed_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  c public.archive_clients;
  job public.archive_assets;
  item public.archive_source_catalog;
begin
  select a.* into c from public.archive_clients a where a.id = (select k.id from public.archive_authorize(p_secret) k) and a.revoked_at is null for update;
  if not found then return; end if;
  update public.archive_clients set seen_at = clock_timestamp() where archive_clients.id = c.id;

  select a.* into job from public.archive_assets a
    where a.project_id = c.project_id and a.eligible and a.storage_state = 'online'
      and (
        (a.state in ('queued','error') and (a.retry_at is null or a.retry_at <= now()))
        or (a.state = 'transferring' and (a.client_id = c.id or a.lease_until <= now()))
      )
    order by (a.client_id = c.id and a.state = 'transferring') desc nulls last, a.created_at, a.id
    limit 1 for update skip locked;
  if not found then
    return query select true, null::uuid, null::uuid, c.project_id, null::text, null::uuid,
      null::text, null::text, null::integer, null::text, null::date, null::text, null::text, null::text;
    return;
  end if;

  select * into item from public.archive_source_catalog a
    where a.project_id = job.project_id and a.source_kind = job.source_kind and a.source_id = job.source_id and a.eligible;
  if not found then
    return query select true, null::uuid, null::uuid, c.project_id, null::text, null::uuid,
      null::text, null::text, null::integer, null::text, null::date, null::text, null::text, null::text;
    return;
  end if;

  update public.archive_assets a set client_id = c.id,
    lease_id = case when job.state = 'transferring' and job.client_id = c.id and job.lease_until > now()
      then job.lease_id else gen_random_uuid() end,
    lease_until = now() + interval '30 minutes', state = 'transferring'
    where a.id = job.id returning * into job;
  return query select true, job.id, job.lease_id, job.project_id, job.source_kind, job.source_id, job.original_name,
    job.original_mime, job.original_bytes, job.sha256, item.day_date, item.day_title, item.context, job.proposed_path;
end;
$$;

create function public.archive_prepare(p_secret text, p_id uuid, p_lease uuid, p_sha text, p_path text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  c public.archive_clients;
begin
  select a.* into c from public.archive_clients a where a.id = (select k.id from public.archive_authorize(p_secret) k)
    and a.revoked_at is null for update;
  if not found or p_sha is null or p_sha !~ '^[0-9a-f]{64}$' or p_path is null or
     p_path !~ '^Unser Hausbau/' or char_length(p_path) > 900 then return false; end if;
  update public.archive_assets
    set sha256 = p_sha, proposed_path = coalesce(proposed_path, p_path)
    where id = p_id and project_id = c.project_id and client_id = c.id and lease_id = p_lease and lease_until > now()
      and state = 'transferring' and storage_state = 'online' and eligible and (sha256 is null or sha256 = p_sha)
      and (proposed_path is null or proposed_path = p_path);
  return found;
end;
$$;

create function public.archive_result(
  p_secret text, p_id uuid, p_lease uuid, p_sha text, p_cloud text, p_error text
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  c public.archive_clients;
begin
  select a.* into c from public.archive_clients a where a.id = (select k.id from public.archive_authorize(p_secret) k)
    and a.revoked_at is null for update;
  if not found then return false; end if;

  if p_error in ('download','checksum','disk','conflict','storage') then
    update public.archive_assets set state = 'error', lease_id = null, lease_until = null, error_code = p_error,
      retry_at = now() + (least(attempt_count + 1, 12) * interval '5 minutes'), attempt_count = attempt_count + 1
      where id = p_id and project_id = c.project_id and client_id = c.id and lease_id = p_lease
        and state = 'transferring' and eligible and lease_until > now();
    return found;
  end if;
  if p_error is not null or p_sha is null or p_cloud is null or p_cloud not in ('uploaded','waiting','unknown','error')
    then return false; end if;
  update public.archive_assets set state = 'verified', verified_at = now(), copy_path = proposed_path, cloud_indicator = p_cloud,
    error_code = null, retry_at = null, lease_id = null, lease_until = null
    where id = p_id and project_id = c.project_id and client_id = c.id and lease_id = p_lease and lease_until > now()
      and sha256 = p_sha and proposed_path is not null and state = 'transferring' and storage_state = 'online' and eligible;
  if not found then return false; end if;
  update public.archive_clients set seen_at = now(), synced_at = now() where id = c.id;
  return true;
end;
$$;

create function public.confirm_archive_copy(p_project uuid, p_id uuid, p_sha text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) then return false; end if;
  update public.archive_assets set state = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid()
  where project_id = p_project and id = p_id and eligible and state = 'verified' and storage_state = 'online'
    and sha256 = p_sha;
  return found;
end;
$$;

create function public.archive_admin_retry(p_project uuid, p_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) then return false; end if;
  update public.archive_assets set state = 'queued', error_code = null, retry_at = null
  where project_id = p_project and id = p_id and eligible and storage_state = 'online' and state = 'error';
  return found;
end;
$$;

-- No client capability grants deletion. An admin must verify a separate iCloud retrieval and wait through retention.
create function public.archive_begin_maintenance(p_project uuid, p_id uuid, p_operation text)
returns table (operation uuid, source_kind text, source_id uuid, original_mime text, original_bytes integer, sha256 text, lease_ends timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  job public.archive_assets;
  retention integer;
begin
  if not public.is_project_admin(p_project) then return; end if;
  select a.* into job from public.archive_assets a where a.project_id = p_project and a.id = p_id and a.state = 'confirmed' and a.eligible for update;
  if not found then return; end if;
  if p_operation = 'remove' then
    select coalesce((select retention_days from public.archive_settings where archive_settings.project_id = p_project), 30) into retention;
    if job.confirmed_at + make_interval(days => retention) > now() or job.storage_state not in ('online','removing') then return; end if;
    if job.storage_state = 'removing' and job.maintenance_until > now() then return; end if;
    update public.archive_assets a set storage_state = 'removing', maintenance_id = gen_random_uuid(), maintenance_until = now() + interval '5 minutes'
      where a.id = job.id returning a.* into job;
  elsif p_operation = 'restore' then
    if job.storage_state not in ('archive_only','restoring') then return; end if;
    if job.storage_state = 'archive_only' or job.maintenance_until <= now() then
      update public.archive_assets a set storage_state = 'restoring', maintenance_id = gen_random_uuid(), maintenance_until = now() + interval '3 hours'
        where a.id = job.id returning a.* into job;
    end if;
  else return;
  end if;
  return query select job.maintenance_id, job.source_kind, job.source_id, job.original_mime, job.original_bytes, job.sha256, job.maintenance_until;
end;
$$;

create function public.archive_finish_maintenance(p_project uuid, p_id uuid, p_operation uuid, p_result text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.archive_assets set storage_state = p_result, maintenance_id = null, maintenance_until = null
  where project_id = p_project and id = p_id and maintenance_id = p_operation and state = 'confirmed'
    and ((p_result in ('archive_only','online') and storage_state = 'removing') or
         (p_result in ('online','archive_only') and storage_state = 'restoring'));
  return found;
end;
$$;

create function public.archive_get_restore(p_project uuid, p_id uuid, p_operation uuid)
returns table (source_kind text, source_id uuid, original_mime text, original_bytes integer, sha256 text)
language sql stable security definer set search_path = ''
as $$
  select a.source_kind, a.source_id, a.original_mime, a.original_bytes, a.sha256 from public.archive_assets a
  where a.project_id = p_project and a.id = p_id and a.maintenance_id = p_operation
    and a.state = 'confirmed' and a.storage_state = 'restoring' and a.eligible and a.maintenance_until > now()
    and public.is_project_admin(p_project)
$$;

create function public.archive_admin_stats(p_project uuid)
returns table (queued bigint, errors bigint, archived bigint, photos bigint, videos bigint, archive_bytes bigint, uploading bigint)
language sql stable security definer set search_path = ''
as $$
  select count(*) filter (where eligible and state in ('queued','transferring','verified')),
    count(*) filter (where eligible and state = 'error'), count(*) filter (where state = 'confirmed'),
    count(*) filter (where state = 'confirmed' and original_mime like 'image/%'),
    count(*) filter (where state = 'confirmed' and original_mime like 'video/%'),
    coalesce(sum(original_bytes) filter (where state = 'confirmed'),0),
    case when public.is_project_admin(p_project) then
      (select count(*) from public.project_media where project_id = p_project and status = 'pending') +
      (select count(*) from public.guest_media where project_id = p_project and state = 'reserved') +
      (select count(*) from public.project_documents where project_id = p_project and state = 'pending')
      else 0 end
  from public.archive_assets where project_id = p_project and public.is_project_admin(p_project)
$$;

revoke all on function public.refresh_archive_asset(uuid,text,uuid), public.update_archive_queue_from_source(),
  public.update_archive_queue_from_review(), public.archive_authorize(text), public.archive_claim(text),
  public.archive_prepare(text,uuid,uuid,text,text), public.archive_result(text,uuid,uuid,text,text,text),
  public.confirm_archive_copy(uuid,uuid,text), public.archive_admin_retry(uuid,uuid),
  public.archive_begin_maintenance(uuid,uuid,text), public.archive_finish_maintenance(uuid,uuid,uuid,text),
  public.archive_get_restore(uuid,uuid,uuid), public.archive_admin_stats(uuid) from public, anon, authenticated;
grant execute on function public.archive_claim(text), public.archive_prepare(text,uuid,uuid,text,text),
  public.archive_result(text,uuid,uuid,text,text,text) to service_role;
grant execute on function public.confirm_archive_copy(uuid,uuid,text), public.archive_admin_retry(uuid,uuid),
  public.archive_begin_maintenance(uuid,uuid,text), public.archive_get_restore(uuid,uuid,uuid), public.archive_admin_stats(uuid) to authenticated;
grant execute on function public.archive_finish_maintenance(uuid,uuid,uuid,text) to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('house-restore','house-restore',false,50331648,
 array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','application/pdf','audio/mp4','audio/webm','audio/ogg','audio/mpeg']);

commit;

-- 20261206001800_storage_reservations.sql
begin;

-- Keep independent totals for registered bytes and maximum concurrent temporary requirements.
create function public.archive_storage_account(p_project uuid)
returns table (registered bigint, committed bigint)
language sql stable security definer set search_path = ''
as $$
  with objects as (
    select case when a.storage_state in ('archive_only','restoring') then 0 else m.original_bytes end::bigint
             + coalesce(m.preview_bytes,0) as bytes,
           case when m.status = 'pending' then 62914560::bigint end as reserved
    from public.project_media m left join public.archive_assets a
      on a.project_id = m.project_id and a.source_kind = 'photo' and a.source_id = m.id
    where m.project_id = p_project
    union all
    select case when a.storage_state in ('archive_only','restoring') then 0 else m.original_bytes end::bigint
             + coalesce(m.preview_bytes,0),
           case when m.state in ('reserved','invalid','deleting') then 54525952::bigint end
    from public.guest_media m left join public.archive_assets a
      on a.project_id = m.project_id and a.source_kind = 'guest' and a.source_id = m.id
    where m.project_id = p_project
    union all
    select case when a.storage_state in ('archive_only','restoring') then 0 else d.bytes end::bigint,
           case when d.state = 'pending' then 12582912::bigint end
    from public.project_documents d left join public.archive_assets a
      on a.project_id = d.project_id and a.source_kind = 'document' and a.source_id = d.id
    where d.project_id = p_project
    union all
    select 0::bigint, 50331648::bigint + a.original_bytes
    from public.archive_assets a where a.project_id = p_project and a.storage_state = 'restoring'
  )
  select coalesce(sum(bytes) filter(where reserved is null), 0)::bigint, coalesce(sum(coalesce(reserved, bytes)),0)::bigint
  from objects
$$;

create function public.project_storage_account(p_project uuid)
returns table (registered bigint, committed bigint)
language sql stable security definer set search_path = ''
as $$
  select s.* from public.archive_storage_account(p_project) s where public.is_project_admin(p_project)
$$;

create or replace function public.project_media_usage(p_project_id uuid)
returns bigint language sql stable security definer set search_path = ''
as $$
  select case when public.is_project_admin(p_project_id)
    then (select s.registered from public.archive_storage_account(p_project_id) s) else 0 end
$$;

create function public.check_archive_capacity() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  settings public.archive_settings;
  required bigint;
  used bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('archive-capacity:' || new.project_id::text,0));
  select * into settings from public.archive_settings where project_id = new.project_id;
  if tg_table_name = 'archive_assets' then
    required := 50331648::bigint + new.original_bytes;
  elsif tg_table_name = 'project_documents' then
    required := 12582912;
  elsif tg_table_name = 'project_media' then
    if new.original_bytes > (case when new.original_mime like 'video/%' then coalesce(settings.video_limit_mb,40) else coalesce(settings.photo_limit_mb,12) end) * 1048576 then
      raise exception using errcode = '23514', message = 'archive_file_limit';
    end if;
    required := 62914560;
  else
    if new.original_bytes > (case when new.original_mime like 'video/%' then coalesce(settings.video_limit_mb,40) else coalesce(settings.photo_limit_mb,12) end) * 1048576 then
      raise exception using errcode = '23514', message = 'archive_file_limit';
    end if;
    required := 54525952;
  end if;
  select s.committed into used from public.archive_storage_account(new.project_id) s;
  if used + required > coalesce(settings.storage_budget_mb,750)::bigint * 1048576 then
    raise exception using errcode = '23514', message = 'archive_storage_limit';
  end if;
  return new;
end;
$$;

create trigger archive_photo_capacity before insert on public.project_media
for each row execute function public.check_archive_capacity();
create trigger archive_guest_capacity before insert on public.guest_media
for each row execute function public.check_archive_capacity();
create trigger archive_document_capacity before insert on public.project_documents
for each row execute function public.check_archive_capacity();
create trigger archive_restore_capacity before update of storage_state on public.archive_assets
for each row when (new.storage_state = 'restoring' and old.storage_state = 'archive_only')
execute function public.check_archive_capacity();

create function public.archive_photo_quality(p_project uuid)
returns integer language sql stable security definer set search_path = ''
as $$
  select coalesce((select photo_quality from public.archive_settings where project_id = p_project),82)::integer
$$;

create function public.record_archive_checksum(p_project uuid, p_kind text, p_source uuid, p_sha text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.archive_assets set sha256 = p_sha
    where project_id = p_project and source_kind = p_kind and source_id = p_source and sha256 is null
      and storage_state = 'online' and eligible and p_sha ~ '^[0-9a-f]{64}$';
  return found;
end;
$$;

revoke all on function public.archive_storage_account(uuid), public.project_storage_account(uuid), public.check_archive_capacity(),
  public.archive_photo_quality(uuid), public.record_archive_checksum(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.project_storage_account(uuid) to authenticated;
grant execute on function public.archive_photo_quality(uuid), public.record_archive_checksum(uuid,text,uuid,text) to service_role;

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
    or p_mime is null or p_mime not in ('image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime')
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

commit;

-- 20261206001900_web_publication.sql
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

-- 20261206002000_admin_video.sql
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

-- 20261206002100_expired_uploads.sql
begin;

alter table public.project_media add column resumable boolean not null default false;
grant insert (resumable) on public.project_media to authenticated;

-- Keep old restore paths so retries cannot leave untracked staging objects.
create table public.archive_restore_uploads (
  project_id uuid not null references public.projects(id) on delete cascade,
  asset_id uuid not null references public.archive_assets(id) on delete cascade,
  operation uuid primary key,
  expires_at timestamptz not null
);
create index archive_restore_uploads_expiry_idx on public.archive_restore_uploads(project_id,expires_at);
alter table public.archive_restore_uploads enable row level security;
revoke all on public.archive_restore_uploads from public, anon, authenticated;

create function public.remember_restore_upload() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.archive_restore_uploads(project_id,asset_id,operation,expires_at)
  values(new.project_id,new.id,new.maintenance_id,new.maintenance_until)
  on conflict (operation) do nothing;
  return new;
end;
$$;
create trigger archive_restore_upload_opened after update of maintenance_id on public.archive_assets for each row
when (new.storage_state = 'restoring' and new.maintenance_id is distinct from old.maintenance_id)
execute function public.remember_restore_upload();

-- A never-published upload may be cleared after its signed URL and any processing attempt have expired.
create function public.expired_admin_uploads(p_project uuid)
returns table (kind text, id uuid, operation uuid)
language sql stable security definer set search_path = ''
as $$
  (select 'photo'::text,m.id,null::uuid from public.project_media m
    where m.project_id = p_project and m.status = 'pending' and m.created_at < now() - case when m.resumable then interval '26 hours' else interval '4 hours' end
    order by m.created_at,m.id limit 24)
  union all
  (select 'document', d.id,null::uuid from public.project_documents d
    where d.project_id = p_project and d.state = 'pending' and d.created_at < now() - interval '4 hours'
    order by d.created_at,d.id limit 24)
  union all
  (select 'restore', r.asset_id, r.operation from public.archive_restore_uploads r
    where r.project_id = p_project and r.expires_at < now() - interval '15 minutes'
    order by r.expires_at,r.operation limit 24)
$$;

create function public.finish_expired_admin_upload(p_project uuid,p_kind text,p_asset uuid,p_operation uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if p_kind = 'photo' then
    delete from public.project_media where project_id = p_project and id = p_asset and status = 'pending'
      and created_at < now() - case when resumable then interval '26 hours' else interval '4 hours' end;
  elsif p_kind = 'document' then
    delete from public.project_documents where project_id = p_project and id = p_asset and state = 'pending' and created_at < now() - interval '4 hours';
  elsif p_kind = 'restore' then
    delete from public.archive_restore_uploads where project_id = p_project and asset_id = p_asset and operation = p_operation
      and expires_at < now() - interval '15 minutes';
    if not found then return false; end if;
    update public.archive_assets a set storage_state = 'archive_only', maintenance_id = null, maintenance_until = null
      where a.project_id = p_project and a.id = p_asset and a.storage_state = 'restoring' and a.maintenance_id = p_operation
        and a.maintenance_until < now() - interval '15 minutes';
    return true;
  else return false;
  end if;
  return found;
end;
$$;

-- Every new sign window is enforced by the row policy, independently of the web action.
alter policy house_original_insert on storage.objects with check (
  bucket_id = 'house-originals' and exists (
    select 1 from public.project_media m where name = m.project_id::text || '/' || m.id::text || '/original'
      and m.status = 'pending' and m.created_at > now() - interval '45 minutes' and public.is_project_admin(m.project_id)
  )
);
alter policy project_document_storage_insert on storage.objects with check (
  bucket_id = 'house-documents' and exists (
    select 1 from public.project_documents d where name = d.project_id::text || '/' || d.id::text || '/document'
      and d.state = 'pending' and d.created_at > now() - interval '45 minutes' and public.is_project_admin(d.project_id)
  )
);

-- Completed files and restores remain available. Historical reservations can no longer become ready.
create function public.reject_expired_admin_upload() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.created_at < now() - interval '3 hours' then
    raise exception using errcode = '23514', message = 'admin_upload_expired';
  end if;
  return new;
end;
$$;
create trigger expired_photo_completion before update of status on public.project_media
for each row when (old.status = 'pending' and old.status is distinct from new.status)
execute function public.reject_expired_admin_upload();
create trigger expired_document_completion before update of state on public.project_documents
for each row when (old.state = 'pending' and old.state is distinct from new.state)
execute function public.reject_expired_admin_upload();

revoke all on function public.remember_restore_upload(), public.expired_admin_uploads(uuid),
  public.finish_expired_admin_upload(uuid,text,uuid,uuid),
  public.reject_expired_admin_upload() from public, anon, authenticated;
grant execute on function public.expired_admin_uploads(uuid),
  public.finish_expired_admin_upload(uuid,text,uuid,uuid) to service_role;
drop trigger archive_restore_capacity on public.archive_assets;
create trigger archive_restore_capacity before update of maintenance_id on public.archive_assets
for each row when (new.storage_state = 'restoring' and new.maintenance_id is distinct from old.maintenance_id)
execute function public.check_archive_capacity();

create or replace function public.archive_storage_account(p_project uuid)
returns table (registered bigint, committed bigint)
language sql stable security definer set search_path = ''
as $$
  with objects as (
    select case when a.storage_state in ('archive_only','restoring') then 0 else m.original_bytes end::bigint
             + coalesce(m.preview_bytes,0) as bytes,
           case when m.status = 'pending' then 62914560::bigint end as reserved
    from public.project_media m left join public.archive_assets a
      on a.project_id = m.project_id and a.source_kind = 'photo' and a.source_id = m.id
    where m.project_id = p_project
    union all
    select case when a.storage_state in ('archive_only','restoring') then 0 else m.original_bytes end::bigint
             + coalesce(m.preview_bytes,0),
           case when m.state in ('reserved','invalid','deleting') then 54525952::bigint end
    from public.guest_media m left join public.archive_assets a
      on a.project_id = m.project_id and a.source_kind = 'guest' and a.source_id = m.id
    where m.project_id = p_project
    union all
    select case when a.storage_state in ('archive_only','restoring') then 0 else d.bytes end::bigint,
           case when d.state = 'pending' then 12582912::bigint end
    from public.project_documents d left join public.archive_assets a
      on a.project_id = d.project_id and a.source_kind = 'document' and a.source_id = d.id
    where d.project_id = p_project
    union all
    select 0::bigint, 50331648::bigint + a.original_bytes
    from public.archive_assets a where a.project_id = p_project and a.storage_state = 'restoring'
    union all
    select 0::bigint, 50331648::bigint
    from public.archive_restore_uploads r join public.archive_assets a on a.project_id = r.project_id and a.id = r.asset_id
    where r.project_id = p_project and (a.storage_state <> 'restoring' or a.maintenance_id is distinct from r.operation)
  )
  select coalesce(sum(bytes) filter(where reserved is null), 0)::bigint, coalesce(sum(coalesce(reserved, bytes)),0)::bigint
  from objects
$$;
commit;

-- 20261206002200_schedule_dependencies.sql
begin;
create table public.task_dependencies (
  project_id uuid not null,
  task_id uuid not null,
  predecessor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(project_id,task_id,predecessor_id),
  foreign key(project_id,task_id) references public.project_tasks(project_id,id) on delete cascade,
  foreign key(project_id,predecessor_id) references public.project_tasks(project_id,id) on delete cascade,
  check (task_id <> predecessor_id)
);
create index task_dependencies_successors_idx on public.task_dependencies(project_id,predecessor_id);
alter table public.task_dependencies enable row level security;
revoke all on public.task_dependencies from public, anon, authenticated;
grant select, delete on public.task_dependencies to authenticated;
grant insert(project_id,task_id,predecessor_id) on public.task_dependencies to authenticated;
create policy task_dependencies_admin on public.task_dependencies to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

-- Include existing Phase-2 links and additional links in one traversal.
create function public.task_dependency_would_loop(p_project uuid,p_task uuid,p_predecessor uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  with recursive edges as (
    select id as task_id, predecessor_id from public.project_tasks where project_id = p_project and predecessor_id is not null
    union all
    select task_id, predecessor_id from public.task_dependencies where project_id = p_project
  ), ancestors(id) as (
    select p_predecessor
    union
    select e.predecessor_id from ancestors a join edges e on e.task_id = a.id
  )
  select exists (select 1 from ancestors where id = p_task)
$$;

create or replace function public.validate_task_dependency() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.predecessor_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text,709));
  if public.task_dependency_would_loop(new.project_id,new.id,new.predecessor_id) then
    raise exception using errcode = '23514', message = 'Circular task dependency';
  end if;
  return new;
end;
$$;

create function public.validate_additional_task_dependency() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text,709));
  if public.task_dependency_would_loop(new.project_id,new.task_id,new.predecessor_id) then
    raise exception using errcode = '23514', message = 'Circular task dependency';
  end if;
  if (select count(*) from public.task_dependencies where project_id = new.project_id and task_id = new.task_id) >= 30 then
    raise exception using errcode = '23514', message = 'Too many predecessors';
  end if;
  return new;
end;
$$;
create trigger task_additional_dependency_guard before insert on public.task_dependencies
for each row execute function public.validate_additional_task_dependency();
revoke all on function public.task_dependency_would_loop(uuid,uuid,uuid),public.validate_additional_task_dependency() from public, anon, authenticated;
commit;

-- 20261206002300_guest_annotations.sql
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

-- 20261206002400_guest_attachments.sql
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

-- 20261206002500_archive_cloud_status.sql
begin;
alter table public.archive_assets add column cloud_checked_at timestamptz;
grant select (cloud_checked_at) on public.archive_assets to authenticated;

create index archive_cloud_status_idx on public.archive_assets(project_id,client_id,cloud_checked_at nulls first,id)
  where eligible and state = 'verified' and cloud_indicator is distinct from 'uploaded';

-- A client can revisit the status of copies it already verified. No Storage access is issued here.
create function public.archive_cloud_checklist(p_secret text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  c public.archive_clients;
  checklist jsonb;
begin
  select a.* into c from public.archive_clients a
    where a.id = (select k.id from public.archive_authorize(p_secret) k) and a.revoked_at is null for update;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', item.id, 'path', item.copy_path)
    order by item.cloud_checked_at nulls first, item.id), '[]'::jsonb)
    into checklist
    from (
      select a.id, a.copy_path, a.cloud_checked_at from public.archive_assets a
      where a.project_id = c.project_id and a.client_id = c.id and a.eligible and a.state = 'verified'
        and a.cloud_indicator is distinct from 'uploaded'
        and (a.cloud_checked_at is null or a.cloud_checked_at <= now() - interval '90 seconds')
      order by a.cloud_checked_at nulls first, a.id limit 20
    ) item;
  return checklist;
end;
$$;

create function public.archive_report_cloud_status(p_secret text,p_updates jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  c public.archive_clients;
  updated integer;
begin
  if jsonb_typeof(p_updates) is distinct from 'array' or jsonb_array_length(p_updates) > 20 then return null; end if;
  select a.* into c from public.archive_clients a
    where a.id = (select k.id from public.archive_authorize(p_secret) k) and a.revoked_at is null for update;
  if not found then return null; end if;

  update public.archive_assets a
    set cloud_indicator = item.cloud, cloud_checked_at = clock_timestamp()
    from jsonb_to_recordset(p_updates) as item(id uuid,cloud text)
    where a.project_id = c.project_id and a.client_id = c.id and a.id = item.id
      and a.eligible and a.state = 'verified' and a.cloud_indicator is distinct from 'uploaded'
      and item.cloud in ('uploaded','waiting','unknown','error');
  get diagnostics updated = row_count;
  return updated;
end;
$$;

revoke all on function public.archive_cloud_checklist(text),public.archive_report_cloud_status(text,jsonb) from public, anon, authenticated;
grant execute on function public.archive_cloud_checklist(text),public.archive_report_cloud_status(text,jsonb) to service_role;
commit;
