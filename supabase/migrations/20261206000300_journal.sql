begin;

create function public.valid_journal_blocks(blocks jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(blocks) = 'array' then
    jsonb_array_length(blocks) <= 60 and not exists (
      select 1 from jsonb_array_elements(blocks) b
      where jsonb_typeof(b) <> 'object'
        or (b->>'kind' in ('text', 'heading', 'quote')) is not true
        or jsonb_typeof(b->'text') is distinct from 'string'
        or char_length(b->>'text') > 4000
    )
    else false end
$$;

create table public.journal_days (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  day_date date not null check (day_date between date '1900-01-01' and date '2200-12-31'),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  summary text not null default '' check (char_length(summary) <= 1000),
  phase text not null default '' check (char_length(phase) <= 100),
  trade text not null default '' check (char_length(trade) <= 100),
  weather text not null default '' check (char_length(weather) <= 300),
  work_done text not null default '' check (char_length(work_done) <= 4000),
  moments text not null default '' check (char_length(moments) <= 4000),
  open_issues text not null default '' check (char_length(open_issues) <= 4000),
  next_steps text not null default '' check (char_length(next_steps) <= 4000),
  blocks jsonb not null default '[]'::jsonb check (public.valid_journal_blocks(blocks)),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, id)
);
create index journal_days_order_idx on public.journal_days(project_id, day_date desc, id);

create table public.journal_publications (
  day_id uuid primary key,
  project_id uuid not null,
  day_date date not null,
  title text not null,
  summary text not null,
  phase text not null,
  trade text not null,
  weather text not null,
  work_done text not null,
  moments text not null,
  blocks jsonb not null,
  published_version integer not null,
  published_at timestamptz not null default now(),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade
);
create index journal_publications_order_idx on public.journal_publications(project_id, day_date desc, day_id);

alter table public.journal_days enable row level security;
alter table public.journal_publications enable row level security;
revoke all on public.journal_days, public.journal_publications from public, anon, authenticated;
grant select, delete on public.journal_days to authenticated;
grant insert (project_id, day_date, title) on public.journal_days to authenticated;
grant update (day_date, title, summary, phase, trade, weather, work_done, moments, open_issues, next_steps, blocks)
  on public.journal_days to authenticated;
grant select on public.journal_publications to authenticated;

create policy journal_days_admin on public.journal_days to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy journal_publications_admin on public.journal_publications for select to authenticated
  using (public.is_project_admin(project_id));

create function public.update_journal_version() returns trigger
  language plpgsql set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.update_journal_version() from public, anon, authenticated;
create trigger journal_version before update on public.journal_days
  for each row execute function public.update_journal_version();

create function public.change_journal_publication(p_project_id uuid, p_day_id uuid, p_version integer, p_publish boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  draft public.journal_days;
begin
  if not public.is_project_admin(p_project_id) then return false; end if;
  select * into draft from public.journal_days
    where project_id = p_project_id and id = p_day_id for update;
  if not found or p_version is distinct from draft.version or p_publish is null then return false; end if;

  if not p_publish then
    delete from public.journal_publications where project_id = p_project_id and day_id = p_day_id;
  else
    insert into public.journal_publications (day_id, project_id, day_date, title, summary, phase, trade, weather, work_done, moments, blocks, published_version)
      values (draft.id, draft.project_id, draft.day_date, draft.title, draft.summary, draft.phase, draft.trade,
              draft.weather, draft.work_done, draft.moments, draft.blocks, draft.version)
      on conflict (day_id) do update set
        day_date = excluded.day_date, title = excluded.title, summary = excluded.summary,
        phase = excluded.phase, trade = excluded.trade, weather = excluded.weather,
        work_done = excluded.work_done, moments = excluded.moments, blocks = excluded.blocks,
        published_version = excluded.published_version, published_at = now();
  end if;
  return true;
end;
$$;
revoke all on function public.change_journal_publication(uuid, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.change_journal_publication(uuid, uuid, integer, boolean) to authenticated;

alter table public.visitor_invites drop constraint visitor_invites_scope_check;
alter table public.visitor_invites add column day_id uuid;
alter table public.visitor_invites add constraint visitor_invite_day_fk
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete cascade;
alter table public.visitor_invites add constraint visitor_invites_scope_check
  check ((scope in ('project', 'upload') and day_id is null) or (scope = 'day' and day_id is not null));
grant select(day_id), insert(day_id) on public.visitor_invites to authenticated;

create function public.read_visitor_days(p_secret text, p_day_id uuid, p_before date, p_after date, p_offset integer, p_limit integer, p_query text, p_phase text, p_trade text)
returns table (day_id uuid, day_date date, title text, summary text, phase text, trade text)
language sql stable security definer set search_path = ''
as $$
  select d.day_id, d.day_date, d.title, d.summary, d.phase, d.trade
  from public.resolve_visitor(p_secret) i
  join public.journal_publications d on d.project_id = i.project_id
  where (i.scope = 'project' or (i.scope = 'day' and i.day_id = d.day_id))
    and (p_day_id is null or d.day_id = p_day_id)
    and (p_before is null or d.day_date <= p_before)
    and (p_after is null or d.day_date >= p_after)
    and (p_query is null or strpos(lower(d.title), lower(left(p_query, 160))) > 0)
    and (p_phase is null or d.phase = left(p_phase, 100))
    and (p_trade is null or d.trade = left(p_trade, 100))
  order by d.day_date desc, d.day_id
  offset greatest(p_offset, 0) limit greatest(1, least(p_limit, 100))
$$;

create function public.read_visitor_day(p_secret text, p_day_id uuid)
returns table (day_id uuid, day_date date, title text, summary text, phase text, trade text,
               weather text, work_done text, moments text, blocks jsonb)
language sql stable security definer set search_path = ''
as $$
  select d.day_id, d.day_date, d.title, d.summary, d.phase, d.trade, d.weather, d.work_done, d.moments, d.blocks
  from public.resolve_visitor(p_secret) i
  join public.journal_publications d on d.project_id = i.project_id
  where (i.scope = 'project' or (i.scope = 'day' and i.day_id = d.day_id))
    and d.day_id = p_day_id
$$;

revoke all on function public.read_visitor_days(text, uuid, date, date, integer, integer, text, text, text),
  public.read_visitor_day(text, uuid) from public, anon, authenticated;
grant execute on function public.read_visitor_days(text, uuid, date, date, integer, integer, text, text, text),
  public.read_visitor_day(text, uuid) to anon;

create function public.count_visitor_days(p_secret text)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.resolve_visitor(p_secret) i
  join public.journal_publications d on d.project_id = i.project_id
  where i.scope = 'project'
$$;
revoke all on function public.count_visitor_days(text) from public, anon, authenticated;
grant execute on function public.count_visitor_days(text) to anon;

commit;
