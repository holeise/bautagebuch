begin;
create table public.helpers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  contact text not null default '' check (char_length(contact) <= 500),
  notes text not null default '' check (char_length(notes) <= 3000),
  skills text not null default '' check (char_length(skills) <= 1000),
  portrait_id uuid,
  created_at timestamptz not null default now(),
  unique (project_id, id)
);
create unique index if not exists project_media_project_id_id_key on public.project_media(project_id, id);
alter table public.helpers add constraint helper_portrait_project_fk foreign key (project_id, portrait_id)
  references public.project_media(project_id, id) on delete set null (portrait_id);
create index helpers_project_name_idx on public.helpers(project_id, name, id);

create table public.helper_work (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  helper_id uuid not null,
  day_id uuid not null,
  minutes smallint not null check (minutes between 1 and 1440),
  activity text not null default '' check (char_length(activity) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (project_id, helper_id) references public.helpers(project_id, id) on delete restrict,
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade,
  unique (project_id, helper_id, day_id)
);
create index helper_work_day_idx on public.helper_work(project_id, day_id);

create table public.helper_visibility (
  project_id uuid primary key references public.projects(id) on delete cascade,
  share_totals boolean not null default false
);

alter table public.helpers enable row level security;
alter table public.helper_work enable row level security;
alter table public.helper_visibility enable row level security;
revoke all on public.helpers, public.helper_work, public.helper_visibility from public, anon, authenticated;
grant select, delete on public.helpers, public.helper_work to authenticated;
grant insert (project_id, name, contact, notes, skills, portrait_id), update (name, contact, notes, skills, portrait_id)
  on public.helpers to authenticated;
grant insert (project_id, helper_id, day_id, minutes, activity), update (minutes, activity)
  on public.helper_work to authenticated;
grant select on public.helper_visibility to authenticated;
grant insert (project_id, share_totals), update (share_totals) on public.helper_visibility to authenticated;
create policy helpers_admin on public.helpers to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy helper_work_admin on public.helper_work to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy helper_visibility_admin on public.helper_visibility to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

create view public.helper_work_report with (security_invoker = true) as
select w.id, w.project_id, w.helper_id, h.name as helper_name, w.day_id, d.day_date, d.title as day_title,
  d.phase, d.trade, w.minutes, w.activity
from public.helper_work w
join public.helpers h on h.project_id = w.project_id and h.id = w.helper_id
join public.journal_days d on d.project_id = w.project_id and d.id = w.day_id;
revoke all on public.helper_work_report from public, anon, authenticated;
grant select on public.helper_work_report to authenticated;

create function public.admin_helper_totals(p_project uuid) returns table (helper_count integer, minutes bigint)
language sql stable set search_path = ''
as $$
  select count(distinct helper_id)::integer, coalesce(sum(w.minutes),0)
  from public.helper_work w where w.project_id = p_project and public.is_project_admin(p_project)
$$;
revoke all on function public.admin_helper_totals(uuid) from public, anon, authenticated;
grant execute on function public.admin_helper_totals(uuid) to authenticated;

create function public.visitor_helper_totals(p_secret text) returns table (helper_count integer, minutes bigint)
language sql stable security definer set search_path = ''
as $$
  select totals.helper_count, totals.minutes
  from public.resolve_visitor(p_secret) i
  join public.helper_visibility v on v.project_id = i.project_id and v.share_totals
  cross join lateral (
    select count(distinct w.helper_id)::integer as helper_count, coalesce(sum(w.minutes),0) as minutes
    from public.helper_work w
    join public.journal_publications d on d.project_id = w.project_id and d.day_id = w.day_id
    where w.project_id = i.project_id
  ) totals
  where i.scope = 'project'
$$;
revoke all on function public.visitor_helper_totals(text) from public, anon, authenticated;
grant execute on function public.visitor_helper_totals(text) to anon;
commit;
