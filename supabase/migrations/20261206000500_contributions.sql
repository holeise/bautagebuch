begin;

create table public.visitor_contributions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  invite_id uuid references public.visitor_invites(id) on delete set null,
  day_id uuid,
  contribution_date date not null check (contribution_date between date '1900-01-01' and date '2200-12-31'),
  author_name text not null default '' check (char_length(author_name) <= 120),
  message text not null check (char_length(btrim(message)) between 1 and 6000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id)
);
create index visitor_contributions_inbox_idx on public.visitor_contributions(project_id, status, created_at desc);
create index visitor_contributions_rate_idx on public.visitor_contributions(invite_id, created_at desc);
create index visitor_contributions_day_idx on public.visitor_contributions(project_id, day_id) where status = 'approved';

alter table public.visitor_contributions enable row level security;
revoke all on public.visitor_contributions from public, anon, authenticated;
grant select, delete on public.visitor_contributions to authenticated;
grant update (day_id, contribution_date, author_name, message, status) on public.visitor_contributions to authenticated;
create policy visitor_contribution_administration on public.visitor_contributions to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

create function public.submit_visitor_contribution(
  p_secret text, p_id uuid, p_day_id uuid, p_date date, p_name text, p_message text
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  invitation public.visitor_invites;
  proposed_date date := p_date;
begin
  if p_id is null or char_length(coalesce(p_name, '')) > 120 or
    char_length(btrim(coalesce(p_message, ''))) not between 1 and 6000 then return 'invalid'; end if;

  -- Serialize submissions and synchronize with invitation rotation.
  select i.* into invitation from public.visitor_invites i
    where i.id = (select id from public.resolve_visitor(p_secret)) for update;
  if not found or not exists (select 1 from public.resolve_visitor(p_secret)) then return 'forbidden'; end if;
  if exists (select 1 from public.visitor_contributions c where c.id = p_id and c.invite_id = invitation.id) then
    return 'saved';
  end if;
  if (select count(*) from public.visitor_contributions
        where invite_id = invitation.id and created_at > now() - interval '1 hour') >= 12 then return 'limited'; end if;
  if p_day_id is not null then
    if invitation.scope = 'upload' or (invitation.scope = 'day' and invitation.day_id <> p_day_id) then return 'forbidden'; end if;
    select d.day_date into proposed_date from public.journal_publications d
      where d.day_id = p_day_id and d.project_id = invitation.project_id;
    if not found then return 'invalid'; end if;
  end if;
  if proposed_date is null or proposed_date not between date '1900-01-01' and date '2200-12-31' then return 'invalid'; end if;

  insert into public.visitor_contributions(id, project_id, invite_id, day_id, contribution_date, author_name, message)
    values (p_id, invitation.project_id, invitation.id, p_day_id, proposed_date, btrim(coalesce(p_name, '')), btrim(p_message))
    on conflict (id) do nothing;
  if not found then return 'invalid'; end if;
  return 'saved';
end;
$$;

create function public.read_visitor_contributions(p_secret text, p_day_id uuid)
returns table (id uuid, message text)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.message from public.resolve_visitor(p_secret) i
  join public.visitor_contributions c on c.project_id = i.project_id
  join public.journal_publications d on d.project_id = c.project_id and d.day_id = c.day_id
  where c.status = 'approved' and c.day_id = p_day_id
    and (i.scope = 'project' or (i.scope = 'day' and i.day_id = p_day_id))
  order by c.created_at desc, c.id
  limit 100
$$;

create function public.end_visitor_session(p_secret text)
returns void language sql security definer set search_path = ''
as $$
  delete from public.visitor_sessions
  where p_secret ~ '^[A-Za-z0-9_-]{43}$'
    and secret_hash = sha256(convert_to(p_secret, 'UTF8'))
$$;

revoke all on function public.submit_visitor_contribution(text, uuid, uuid, date, text, text),
  public.read_visitor_contributions(text, uuid), public.end_visitor_session(text) from public, anon, authenticated;
grant execute on function public.submit_visitor_contribution(text, uuid, uuid, date, text, text),
  public.read_visitor_contributions(text, uuid), public.end_visitor_session(text) to anon;

commit;
