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
