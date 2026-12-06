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
