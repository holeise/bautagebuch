begin;
create table public.task_dependencies (
  project_id uuid not null,
  task_id uuid not null,
  predecessor_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(project_id,task_id,predecessor_id),
  foreign key(project_id,task_id) references public.project_tasks(project_id,id) on delete cascade,
  foreign key(project_id,predecessor_id) references public.project_tasks(project_id,id) on delete cascade,
  check (task_id <> predecessor_id)
);
create index task_dependencies_successors_idx on public.task_dependencies(project_id,predecessor_id);
alter table public.task_dependencies enable row level security;
revoke all on public.task_dependencies from public, anon, authenticated;
grant select, delete on public.task_dependencies to authenticated;
grant insert(project_id,task_id,predecessor_id) on public.task_dependencies to authenticated;
create policy task_dependencies_admin on public.task_dependencies to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

-- Include existing Phase-2 links and additional links in one traversal.
create function public.task_dependency_would_loop(p_project uuid,p_task uuid,p_predecessor uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  with recursive edges as (
    select id as task_id, predecessor_id from public.project_tasks where project_id = p_project and predecessor_id is not null
    union all
    select task_id, predecessor_id from public.task_dependencies where project_id = p_project
  ), ancestors(id) as (
    select p_predecessor
    union
    select e.predecessor_id from ancestors a join edges e on e.task_id = a.id
  )
  select exists (select 1 from ancestors where id = p_task)
$$;

create or replace function public.validate_task_dependency() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.predecessor_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text,709));
  if public.task_dependency_would_loop(new.project_id,new.id,new.predecessor_id) then
    raise exception using errcode = '23514', message = 'Circular task dependency';
  end if;
  return new;
end;
$$;

create function public.validate_additional_task_dependency() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text,709));
  if public.task_dependency_would_loop(new.project_id,new.task_id,new.predecessor_id) then
    raise exception using errcode = '23514', message = 'Circular task dependency';
  end if;
  if (select count(*) from public.task_dependencies where project_id = new.project_id and task_id = new.task_id) >= 30 then
    raise exception using errcode = '23514', message = 'Too many predecessors';
  end if;
  return new;
end;
$$;
create trigger task_additional_dependency_guard before insert on public.task_dependencies
for each row execute function public.validate_additional_task_dependency();
revoke all on function public.task_dependency_would_loop(uuid,uuid,uuid),public.validate_additional_task_dependency() from public, anon, authenticated;
commit;
