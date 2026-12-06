begin;
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  meeting_date date not null check (meeting_date between date '1900-01-01' and date '2200-12-31'),
  meeting_time time,
  participants text not null default '' check (char_length(participants) <= 1500),
  company text not null default '' check (char_length(company) <= 160),
  trade text not null default '' check (char_length(trade) <= 120),
  notes text not null default '' check (char_length(notes) <= 25000),
  sketch jsonb not null default '[]'::jsonb check (jsonb_typeof(sketch) = 'array' and octet_length(sketch::text) <= 500000),
  sketch_version integer not null default 1,
  background_id uuid,
  created_at timestamptz not null default now(),
  unique (project_id, id)
);
create index meetings_project_idx on public.meetings(project_id, meeting_date desc, id);
create table public.meeting_contacts (
  project_id uuid not null,
  meeting_id uuid not null,
  contact_id uuid not null,
  foreign key (project_id, meeting_id) references public.meetings(project_id, id) on delete cascade,
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete cascade,
  primary key (project_id, meeting_id, contact_id)
);
create index meeting_contacts_contact_idx on public.meeting_contacts(project_id, contact_id);

alter table public.meetings enable row level security;
alter table public.meeting_contacts enable row level security;
revoke all on public.meetings, public.meeting_contacts from public, anon, authenticated;
grant select, delete on public.meetings to authenticated;
grant insert (project_id, title, meeting_date), update (sketch, notes, background_id) on public.meetings to authenticated;
grant select on public.meeting_contacts to authenticated;
create policy meetings_admin on public.meetings to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy meeting_contacts_admin on public.meeting_contacts for select to authenticated using (public.is_project_admin(project_id));

create function public.save_meeting_detail(
  p_project uuid, p_id uuid, p_title text, p_date date, p_time time, p_company text, p_trade text, p_participants text, p_contacts uuid[]
) returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_project_admin(p_project) or cardinality(p_contacts) > 30 then return false; end if;
  update public.meetings set title = p_title, meeting_date = p_date, meeting_time = p_time,
    company = p_company, trade = p_trade, participants = p_participants
    where project_id = p_project and id = p_id;
  if not found then return false; end if;
  delete from public.meeting_contacts where project_id = p_project and meeting_id = p_id;
  insert into public.meeting_contacts(project_id, meeting_id, contact_id)
    select distinct p_project, p_id, contact from unnest(p_contacts) contact;
  return true;
end;
$$;
revoke all on function public.save_meeting_detail(uuid,uuid,text,date,time,text,text,text,uuid[]) from public, anon, authenticated;
grant execute on function public.save_meeting_detail(uuid,uuid,text,date,time,text,text,text,uuid[]) to authenticated;

create function public.update_meeting_sketch_version() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.sketch_version := old.sketch_version + 1;
  return new;
end;
$$;
revoke all on function public.update_meeting_sketch_version() from public, anon, authenticated;
create trigger meeting_sketch_version before update of sketch, notes, background_id on public.meetings
  for each row execute function public.update_meeting_sketch_version();

alter table public.project_documents add column meeting_id uuid;
alter table public.project_documents add constraint project_document_meeting_fk
  foreign key (project_id, meeting_id) references public.meetings(project_id, id) on delete restrict;
alter table public.project_documents drop constraint project_documents_check;
alter table public.project_documents add constraint project_document_owner_check
  check (num_nonnulls(contact_id, position_id, meeting_id) = 1);
alter table public.project_documents drop constraint project_documents_mime_check;
alter table public.project_documents add constraint project_document_mime_check check (
  mime in ('application/pdf','image/jpeg','image/png') or
  (meeting_id is not null and mime in ('audio/mp4','audio/webm','audio/ogg','audio/mpeg'))
);
alter table public.project_documents add constraint meeting_document_unique unique (project_id, meeting_id, id);
alter table public.meetings add constraint meeting_background_fk
  foreign key (project_id, id, background_id) references public.project_documents(project_id, meeting_id, id) on delete set null (background_id);
create index project_documents_meeting_idx on public.project_documents(project_id, meeting_id);
grant insert (meeting_id) on public.project_documents to authenticated;
update storage.buckets set allowed_mime_types = array['application/pdf','image/jpeg','image/png','audio/mp4','audio/webm','audio/ogg','audio/mpeg']
  where id = 'house-documents';

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  section text not null default '' check (char_length(section) <= 120),
  trade text not null default '' check (char_length(trade) <= 120),
  start_date date not null check (start_date between date '1900-01-01' and date '2200-12-31'),
  end_date date not null check (end_date between start_date and date '2200-12-31'),
  actual_start date,
  actual_end date,
  progress smallint not null default 0 check (progress between 0 and 100),
  state text not null default 'open' check (state in ('open','doing','blocked','done')),
  contact_id uuid,
  meeting_id uuid,
  day_id uuid,
  predecessor_id uuid,
  milestone boolean not null default false,
  share_milestone boolean not null default false,
  created_at timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete set null (contact_id),
  foreign key (project_id, meeting_id) references public.meetings(project_id, id) on delete set null (meeting_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id),
  foreign key (project_id, predecessor_id) references public.project_tasks(project_id, id) on delete set null (predecessor_id),
  check (actual_start is null or actual_end is null or actual_end >= actual_start),
  check (not share_milestone or milestone)
);
create index project_tasks_date_idx on public.project_tasks(project_id, start_date, end_date);
create index project_tasks_meeting_idx on public.project_tasks(project_id, meeting_id);
create index project_tasks_dependency_idx on public.project_tasks(project_id, predecessor_id);
alter table public.project_tasks enable row level security;
revoke all on public.project_tasks from public, anon, authenticated;
grant select, delete on public.project_tasks to authenticated;
grant insert (project_id, title, description, section, trade, start_date, end_date, actual_start, actual_end, progress, state, contact_id, meeting_id, day_id, predecessor_id, milestone, share_milestone),
  update (title, description, section, trade, start_date, end_date, actual_start, actual_end, progress, state, contact_id, meeting_id, day_id, predecessor_id, milestone, share_milestone)
on public.project_tasks to authenticated;
create policy project_tasks_admin on public.project_tasks to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

create function public.validate_task_dependency() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.predecessor_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 709));
  if exists (
    with recursive parents(id, predecessor_id) as (
      select t.id, t.predecessor_id from public.project_tasks t
      where t.project_id = new.project_id and t.id = new.predecessor_id
      union
      select t.id, t.predecessor_id from public.project_tasks t
      join parents p on p.predecessor_id = t.id where t.project_id = new.project_id
    ) select 1 from parents where id = new.id
  ) or new.predecessor_id = new.id then
    raise exception using errcode = '23514', message = 'Circular task dependency';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_task_dependency() from public, anon, authenticated;
create trigger task_dependency_guard before insert or update of predecessor_id on public.project_tasks
  for each row execute function public.validate_task_dependency();

alter table public.project_milestones add column task_id uuid unique references public.project_tasks(id) on delete cascade;
create function public.sync_task_milestone() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not new.milestone then
    delete from public.project_milestones where task_id = new.id;
  else
    insert into public.project_milestones(project_id, title, milestone_date, is_published, task_id)
      values (new.project_id, new.title, new.end_date, new.share_milestone, new.id)
      on conflict (task_id) do update set title = excluded.title, milestone_date = excluded.milestone_date, is_published = excluded.is_published;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_task_milestone() from public, anon, authenticated;
create trigger task_milestone after insert or update of title, end_date, milestone, share_milestone on public.project_tasks
  for each row execute function public.sync_task_milestone();

commit;
