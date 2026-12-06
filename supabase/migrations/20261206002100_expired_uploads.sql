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
