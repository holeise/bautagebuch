begin;
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  company text not null check (char_length(btrim(company)) between 1 and 160),
  person text not null default '' check (char_length(person) <= 120),
  trade text not null default '' check (char_length(trade) <= 120),
  phone text not null default '' check (char_length(phone) <= 60),
  mobile text not null default '' check (char_length(mobile) <= 60),
  email text not null default '' check (char_length(email) <= 254),
  address text not null default '' check (char_length(address) <= 700),
  website text not null default '' check (char_length(website) <= 2048),
  notes text not null default '' check (char_length(notes) <= 4000),
  search_text text generated always as (lower(company || ' ' || person || ' ' || trade || ' ' || email || ' ' || phone || ' ' || mobile)) stored,
  created_at timestamptz not null default now(),
  unique (project_id, id)
);
create index contacts_project_idx on public.contacts(project_id, trade, company);
alter table public.contacts enable row level security;
revoke all on public.contacts from public, anon, authenticated;
grant select, delete on public.contacts to authenticated;
grant insert (project_id, company, person, trade, phone, mobile, email, address, website, notes),
  update (company, person, trade, phone, mobile, email, address, website, notes) on public.contacts to authenticated;
create policy contacts_admin on public.contacts to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
commit;
