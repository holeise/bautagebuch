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
