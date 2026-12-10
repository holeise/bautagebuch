-- Casa del Holei: einmaliges Helfertage-Upgrade auf Schema-Stand 028.

begin;

alter table public.helpers add column is_active boolean not null default true;
grant update (is_active) on public.helpers to authenticated;

create table public.helper_attendance (
  project_id uuid not null,
  day_id uuid not null,
  helper_id uuid not null,
  primary key (project_id, day_id, helper_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade,
  foreign key (project_id, helper_id) references public.helpers(project_id, id) on delete restrict
);
create index helper_attendance_person_idx on public.helper_attendance(project_id, helper_id, day_id);
alter table public.helper_attendance enable row level security;
revoke all on public.helper_attendance from public, anon, authenticated;
grant select on public.helper_attendance to authenticated;
create policy helper_attendance_admin on public.helper_attendance for select to authenticated
  using (public.is_project_admin(project_id));

create view public.helper_attendance_report with (security_invoker = true) as
select a.project_id, a.helper_id, a.day_id, d.day_date, d.title as day_title
from public.helper_attendance a
join public.journal_days d on d.project_id = a.project_id and d.id = a.day_id
join public.journal_publications p on p.project_id = a.project_id and p.day_id = a.day_id;
revoke all on public.helper_attendance_report from public, anon, authenticated;
grant select on public.helper_attendance_report to authenticated;

create function public.save_journal_with_attendance(p_project uuid, p_day uuid, p_version integer, p_draft jsonb, p_helpers uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  next_version integer;
begin
  if not public.is_project_admin(p_project) then return null; end if;
  perform 1 from public.journal_days d
    where d.project_id = p_project and d.id = p_day and d.version = p_version for update;
  if not found then return null; end if;

  if p_helpers is null or cardinality(p_helpers) > 2000 or exists (
    select 1 from unnest(p_helpers) selected(id)
    where not exists (
      select 1 from public.helpers h
      where h.project_id = p_project and h.id = selected.id
        and (h.is_active or exists (
          select 1 from public.helper_attendance a
          where a.project_id = p_project and a.day_id = p_day and a.helper_id = h.id
        ))
    )
  ) then raise exception using errcode = '22023', message = 'Invalid helper selection'; end if;

  update public.journal_days d set
    day_date = (p_draft->>'day_date')::date, title = p_draft->>'title', summary = p_draft->>'summary',
    phase = p_draft->>'phase', trade = p_draft->>'trade', weather = p_draft->>'weather',
    work_done = p_draft->>'work_done', moments = p_draft->>'moments', open_issues = p_draft->>'open_issues',
    next_steps = p_draft->>'next_steps', blocks = p_draft->'blocks'
  where d.project_id = p_project and d.id = p_day returning d.version into next_version;

  delete from public.helper_attendance
    where project_id = p_project and day_id = p_day and not (helper_id = any(p_helpers));
  insert into public.helper_attendance(project_id, day_id, helper_id)
    select p_project, p_day, id from unnest(p_helpers) selected(id)
    on conflict do nothing;
  return next_version;
end;
$$;
revoke all on function public.save_journal_with_attendance(uuid,uuid,integer,jsonb,uuid[]) from public, anon, authenticated;
grant execute on function public.save_journal_with_attendance(uuid,uuid,integer,jsonb,uuid[]) to authenticated;

create function public.read_visitor_day_helpers(p_secret text, p_day uuid)
returns table (name text) language sql stable security definer set search_path = '' as $$
  select h.name from public.resolve_visitor(p_secret) i
  join public.journal_publications p on p.project_id = i.project_id and p.day_id = p_day
  join public.helper_attendance a on a.project_id = p.project_id and a.day_id = p.day_id
  join public.helpers h on h.project_id = a.project_id and h.id = a.helper_id
  where i.scope = 'project' or (i.scope = 'day' and i.day_id = p_day)
  order by h.name, h.id
$$;
revoke all on function public.read_visitor_day_helpers(text,uuid) from public, anon, authenticated;
grant execute on function public.read_visitor_day_helpers(text,uuid) to anon;
revoke all on function public.visitor_helper_totals(text) from public, anon, authenticated;

-- Preserve the time, original identifiers and current report context once, including
-- for days that may later be edited or deleted by the normal journal workflow.
lock table public.helper_work in share row exclusive mode;
create table public.helper_work_archive (
  like public.helper_work,
  primary key (id),
  foreign key (project_id) references public.projects(id) on delete cascade,
  foreign key (project_id, helper_id) references public.helpers(project_id, id) on delete restrict,
  helper_name text not null,
  day_date date not null,
  day_title text not null,
  phase text not null,
  trade text not null
);
insert into public.helper_work_archive
  (id, project_id, helper_id, day_id, minutes, activity, created_at, helper_name, day_date, day_title, phase, trade)
select w.id,w.project_id,w.helper_id,w.day_id,w.minutes,w.activity,w.created_at,r.helper_name,r.day_date,r.day_title,r.phase,r.trade
from public.helper_work w join public.helper_work_report r on r.id = w.id and r.project_id = w.project_id;
create index helper_work_archive_report_idx on public.helper_work_archive(project_id, day_date desc, id);
alter table public.helper_work_archive enable row level security;
revoke all on public.helper_work_archive from public, anon, authenticated;
grant select on public.helper_work_archive to authenticated;
create policy helper_work_archive_admin on public.helper_work_archive for select to authenticated
  using (public.is_project_admin(project_id));
revoke delete, insert, update on public.helper_work from public, anon, authenticated;
revoke insert (project_id, helper_id, day_id, minutes, activity), update (minutes, activity)
  on public.helper_work from public, anon, authenticated;

create or replace view public.helper_work_report with (security_invoker = true) as
select id,project_id,helper_id,helper_name,day_id,day_date,day_title,phase,trade,minutes,activity
from public.helper_work_archive;

commit;
