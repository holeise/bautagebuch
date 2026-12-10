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
