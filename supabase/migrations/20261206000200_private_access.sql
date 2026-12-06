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
