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
