begin;

alter table public.helper_attendance
  add column hours smallint check (hours between 0 and 24);

create or replace view public.helper_attendance_report with (security_invoker = true) as
select a.project_id, a.helper_id, a.day_id, d.day_date, d.title as day_title, a.hours
from public.helper_attendance a
join public.journal_days d on d.project_id = a.project_id and d.id = a.day_id
join public.journal_publications p on p.project_id = a.project_id and p.day_id = a.day_id;

create function public.save_journal_with_helper_hours(
  p_project uuid, p_day uuid, p_version integer, p_draft jsonb, p_hours jsonb
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  helpers uuid[];
  next_version integer;
begin
  if not public.is_project_admin(p_project) then return null; end if;
  if jsonb_typeof(p_hours) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Invalid helper hours';
  end if;

  select array(select key::uuid from jsonb_object_keys(p_hours) as ids(key) limit 2001) into helpers;
  if cardinality(helpers) > 2000 or exists (
    select 1 from jsonb_each(p_hours) h
    where h.key <> (h.key::uuid)::text
      or (h.value <> 'null'::jsonb and (
        jsonb_typeof(h.value) <> 'number' or h.value::text !~ '^([0-9]|1[0-9]|2[0-4])$'
      ))
  ) then raise exception using errcode = '22023', message = 'Invalid helper hours'; end if;

  -- Reuse the version check, row lock and project-scoped attendance validation in
  -- the same transaction. An unsuccessful save must never modify the hours.
  next_version := public.save_journal_with_attendance(p_project, p_day, p_version, p_draft, helpers);
  if next_version is null then return null; end if;

  update public.helper_attendance a set hours = h.value::smallint
  from jsonb_each_text(p_hours) h
  where a.project_id = p_project and a.day_id = p_day and a.helper_id = h.key::uuid
    and a.hours is distinct from h.value::smallint;

  return next_version;
end;
$$;
revoke all on function public.save_journal_with_helper_hours(uuid,uuid,integer,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.save_journal_with_helper_hours(uuid,uuid,integer,jsonb,jsonb) to authenticated;

commit;
