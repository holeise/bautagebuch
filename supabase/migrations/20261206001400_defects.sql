begin;
create table public.defects (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 12000),
  reported_date date not null check (reported_date between date '1900-01-01' and date '2200-12-31'),
  due_date date check (due_date between date '1900-01-01' and date '2200-12-31'),
  closed_date date check (closed_date >= reported_date),
  trade text not null default '' check (char_length(trade) <= 120),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  state text not null default 'open' check (state in ('open','reported','working','fixed','accepted')),
  contact_id uuid,
  task_id uuid,
  day_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, id),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete set null (contact_id),
  foreign key (project_id, task_id) references public.project_tasks(project_id, id) on delete set null (task_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id)
);
create index defects_project_due_idx on public.defects(project_id, state, due_date);
create index defects_task_idx on public.defects(project_id, task_id);
create table public.defect_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  defect_id uuid not null,
  state text not null,
  priority text not null,
  due_date date,
  changed_by uuid,
  created_at timestamptz not null default now(),
  foreign key (project_id, defect_id) references public.defects(project_id, id) on delete cascade
);
create index defect_history_idx on public.defect_history(project_id, defect_id, created_at desc);

create table public.defect_photos (
  project_id uuid not null,
  defect_id uuid not null,
  photo_id uuid not null,
  stage text not null check (stage in ('before','after')),
  created_at timestamptz not null default now(),
  primary key (project_id, defect_id, photo_id),
  foreign key (project_id, defect_id) references public.defects(project_id, id) on delete cascade,
  foreign key (project_id, photo_id) references public.project_media(project_id, id) on delete restrict
);
create index defect_photos_media_idx on public.defect_photos(project_id, photo_id);

alter table public.defects enable row level security;
alter table public.defect_history enable row level security;
alter table public.defect_photos enable row level security;
revoke all on public.defects, public.defect_history, public.defect_photos from public, anon, authenticated;
grant select on public.defects, public.defect_history, public.defect_photos to authenticated;
grant delete on public.defects, public.defect_photos to authenticated;
grant insert (project_id, title, description, reported_date, due_date, closed_date, trade, priority, state, contact_id, task_id, day_id),
  update (title, description, reported_date, due_date, closed_date, trade, priority, state, contact_id, task_id, day_id)
on public.defects to authenticated;
grant insert (project_id, defect_id, photo_id, stage), update(stage) on public.defect_photos to authenticated;
create policy defects_admin on public.defects to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));
create policy defect_history_admin on public.defect_history for select to authenticated using (public.is_project_admin(project_id));
create policy defect_photos_admin on public.defect_photos to authenticated using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

create function public.set_defect_lifecycle() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.state = 'accepted' then
    new.closed_date := coalesce(new.closed_date, greatest(new.reported_date, (now() at time zone 'Europe/Berlin')::date));
  elsif new.state <> 'fixed' then
    new.closed_date := null;
  end if;
  return new;
end;
$$;
create trigger defect_lifecycle before insert or update on public.defects for each row execute function public.set_defect_lifecycle();

create function public.append_defect_history() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or (new.state, new.priority, new.due_date) is distinct from (old.state, old.priority, old.due_date) then
    insert into public.defect_history(project_id, defect_id, state, priority, due_date, changed_by)
    values (new.project_id, new.id, new.state, new.priority, new.due_date, auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function public.set_defect_lifecycle(), public.append_defect_history() from public, anon, authenticated;
create trigger defect_audit after insert or update on public.defects for each row execute function public.append_defect_history();

create function public.ensure_private_defect_photo() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.project_media m where m.project_id = new.project_id and m.id = new.photo_id
    and m.status = 'ready' and not m.is_published for update;
  if not found then raise exception using errcode = '23514', message = 'Defect photo must be private'; end if;
  return new;
end;
$$;
create function public.keep_defect_photo_private() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.is_published and exists (
    select 1 from public.defect_photos p where p.project_id = new.project_id and p.photo_id = new.id
  ) then raise exception using errcode = '23514', message = 'Remove the defect association before publishing'; end if;
  return new;
end;
$$;
revoke all on function public.ensure_private_defect_photo(), public.keep_defect_photo_private() from public, anon, authenticated;
create trigger defect_photo_guard before insert on public.defect_photos for each row execute function public.ensure_private_defect_photo();
create trigger project_media_defect_guard before update of is_published on public.project_media for each row execute function public.keep_defect_photo_private();

commit;
