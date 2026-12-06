begin;
create table public.budget_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  limit_cents bigint not null check (limit_cents between 0 and 900000000000)
);
create table public.budget_positions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  trade text not null default '' check (char_length(trade) <= 120),
  category text not null default '' check (char_length(category) <= 120),
  din_group text not null default '' check (din_group = '' or din_group ~ '^[0-9]{3}$'),
  planned_cents bigint not null check (planned_cents between 0 and 900000000000),
  contact_id uuid,
  day_id uuid,
  created_at timestamptz not null default now(),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete set null (contact_id),
  foreign key (project_id, day_id) references public.journal_days(project_id, id) on delete set null (day_id),
  unique (project_id, id)
);
create index budget_positions_project_idx on public.budget_positions(project_id, trade, category);
create table public.budget_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  position_id uuid not null,
  parent_id uuid,
  kind text not null check (kind in ('offer','order','variation','invoice','payment')),
  reference text not null check (char_length(btrim(reference)) between 1 and 160),
  entry_date date not null check (entry_date between date '1900-01-01' and date '2200-12-31'),
  due_date date check (due_date between date '1900-01-01' and date '2200-12-31'),
  amount_cents bigint not null check (amount_cents between -900000000000 and 900000000000
    and ((kind = 'variation' and amount_cents <> 0) or (kind <> 'variation' and amount_cents > 0))),
  created_at timestamptz not null default now(),
  unique (project_id, position_id, id),
  foreign key (project_id, position_id) references public.budget_positions(project_id, id) on delete restrict,
  foreign key (project_id, position_id, parent_id) references public.budget_entries(project_id, position_id, id) on delete restrict,
  check (due_date is null or kind = 'invoice'),
  check ((kind in ('variation','payment') and parent_id is not null) or kind = 'invoice'
    or (kind in ('offer','order') and parent_id is null))
);
create index budget_entries_position_idx on public.budget_entries(project_id, position_id, entry_date desc);
create index budget_entries_parent_idx on public.budget_entries(project_id, parent_id) where parent_id is not null;
create unique index budget_invoice_reference_idx on public.budget_entries(project_id, position_id, lower(btrim(reference))) where kind = 'invoice';

create function public.check_budget_parent_and_payments() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  parent public.budget_entries;
  used bigint;
begin
  if new.parent_id is not null then
    select * into parent from public.budget_entries
      where project_id = new.project_id and position_id = new.position_id and id = new.parent_id for update;
    if not found or (new.kind = 'payment' and parent.kind <> 'invoice')
      or (new.kind in ('variation','invoice') and parent.kind <> 'order') then
      raise exception using errcode = '23503', message = 'Invalid parent entry';
    end if;
  end if;
  if new.kind = 'payment' then
    select coalesce(sum(amount_cents), 0) into used from public.budget_entries
      where project_id = new.project_id and parent_id = new.parent_id and kind = 'payment' and id <> new.id;
    if used + new.amount_cents > parent.amount_cents then
      raise exception using errcode = '23514', message = 'Payments exceed invoice amount';
    end if;
  end if;
  if new.kind = 'invoice' then
    select coalesce(sum(amount_cents), 0) into used from public.budget_entries
      where project_id = new.project_id and parent_id = new.id and kind = 'payment';
    if used > new.amount_cents then
      raise exception using errcode = '23514', message = 'Invoice is below recorded payments';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_budget_parent_and_payments() from public, anon, authenticated;
create trigger budget_entry_guard before insert or update on public.budget_entries
  for each row execute function public.check_budget_parent_and_payments();

alter table public.budget_settings enable row level security;
alter table public.budget_positions enable row level security;
alter table public.budget_entries enable row level security;
revoke all on public.budget_settings, public.budget_positions, public.budget_entries from public, anon, authenticated;
grant select on public.budget_settings, public.budget_positions, public.budget_entries to authenticated;
grant delete on public.budget_positions, public.budget_entries to authenticated;
grant insert (project_id, limit_cents), update (limit_cents) on public.budget_settings to authenticated;
grant insert (project_id, title, trade, category, din_group, planned_cents, contact_id, day_id),
  update (title, trade, category, din_group, planned_cents, contact_id, day_id) on public.budget_positions to authenticated;
grant insert (project_id, position_id, parent_id, kind, reference, entry_date, due_date, amount_cents),
  update (reference, entry_date, due_date, amount_cents) on public.budget_entries to authenticated;
create policy budget_settings_admin on public.budget_settings to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy budget_positions_admin on public.budget_positions to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create policy budget_entries_admin on public.budget_entries to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

create view public.budget_summary with (security_invoker = true) as
with totals as (
  select project_id, position_id,
    coalesce(sum(amount_cents) filter (where kind = 'offer'), 0) as offered_cents,
    coalesce(sum(amount_cents) filter (where kind in ('order','variation')), 0) as committed_cents,
    count(*) filter (where kind = 'order') as orders,
    coalesce(sum(amount_cents) filter (where kind = 'invoice'), 0) as billed_cents,
    coalesce(sum(amount_cents) filter (where kind = 'payment'), 0) as paid_cents
  from public.budget_entries group by project_id, position_id
)
select p.id, p.project_id, p.title, p.trade, p.category, p.din_group, p.planned_cents, p.contact_id, p.day_id,
  coalesce(t.offered_cents, 0) as offered_cents, greatest(t.committed_cents, 0) as committed_cents,
  coalesce(t.billed_cents, 0) as billed_cents, coalesce(t.paid_cents, 0) as paid_cents,
  coalesce(t.billed_cents - t.paid_cents, 0) as open_cents,
  greatest(case when coalesce(t.orders, 0) = 0 then p.planned_cents else greatest(t.committed_cents, 0) end,
    coalesce(t.billed_cents, 0)) as forecast_cents
from public.budget_positions p
left join totals t on t.project_id = p.project_id and t.position_id = p.id;

create view public.budget_invoice_status with (security_invoker = true) as
select i.id, i.project_id, i.position_id, i.reference, i.due_date, i.amount_cents,
  coalesce(sum(p.amount_cents),0) as paid_cents, i.amount_cents - coalesce(sum(p.amount_cents),0) as open_cents
from public.budget_entries i
left join public.budget_entries p on p.project_id = i.project_id and p.parent_id = i.id and p.kind = 'payment'
where i.kind = 'invoice' group by i.id;
revoke all on public.budget_summary, public.budget_invoice_status from public, anon, authenticated;
grant select on public.budget_summary, public.budget_invoice_status to authenticated;

create function public.admin_budget_totals(p_project uuid)
returns table (planned bigint, committed bigint, paid bigint, outstanding bigint, forecast bigint, limit_cents bigint)
language sql stable set search_path = ''
as $$
  select coalesce(sum(s.planned_cents),0), coalesce(sum(s.committed_cents),0), coalesce(sum(s.paid_cents),0),
    coalesce(sum(s.open_cents),0), coalesce(sum(s.forecast_cents),0), b.limit_cents
  from public.budget_summary s
  full join public.budget_settings b on b.project_id = s.project_id
  where coalesce(s.project_id, b.project_id) = p_project and public.is_project_admin(p_project)
  group by b.limit_cents
$$;
revoke all on function public.admin_budget_totals(uuid) from public, anon, authenticated;
grant execute on function public.admin_budget_totals(uuid) to authenticated;
commit;
