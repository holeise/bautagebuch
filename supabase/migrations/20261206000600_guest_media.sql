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
