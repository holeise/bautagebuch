-- Casa del Holei: einmaliges Kontakt-Upgrade auf Schema-Stand 029.

begin;

alter table public.contacts
  add column category text not null default '' check (char_length(category) <= 120),
  add column street text not null default '' check (char_length(street) <= 180),
  add column postal_code text not null default '' check (char_length(postal_code) <= 20),
  add column city text not null default '' check (char_length(city) <= 120),
  add column updated_at timestamptz;
update public.contacts set updated_at = created_at;
alter table public.contacts alter column updated_at set not null, alter column updated_at set default now();
grant insert (category, street, postal_code, city), update (category, street, postal_code, city)
  on public.contacts to authenticated;
create index contacts_updated_idx on public.contacts(project_id, updated_at desc, id);

create function public.touch_contact_record() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.touch_contact_record() from public, anon, authenticated;
create trigger contact_updated before update on public.contacts for each row execute function public.touch_contact_record();

create table public.contact_information (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  contact_id uuid not null,
  entry_date date not null check (entry_date between date '1900-01-01' and date '2200-12-31'),
  kind text not null default '' check (kind in ('','phone','email','meeting','agreement','offer','delivery','note')),
  title text not null default '' check (char_length(title) <= 160),
  body text not null check (char_length(btrim(body)) between 1 and 6000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete cascade
);
create index contact_information_order_idx on public.contact_information(project_id, contact_id, entry_date desc, created_at desc, id);
alter table public.contact_information enable row level security;
revoke all on public.contact_information from public, anon, authenticated;
grant select, delete on public.contact_information to authenticated;
grant insert (project_id, contact_id, entry_date, kind, title, body), update (entry_date, kind, title, body)
  on public.contact_information to authenticated;
create policy contact_information_admin on public.contact_information to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));
create trigger contact_information_updated before update on public.contact_information for each row execute function public.touch_contact_record();

create view public.contact_directory with (security_invoker = true) as
select c.*, lower(c.company) as company_sort, nullif(lower(c.person), '') as person_sort, nullif(lower(c.trade), '') as trade_sort,
  lower(concat_ws(' ', c.search_text, c.category, c.street, c.postal_code, c.city, c.address, c.website, c.notes,
  (select string_agg(concat_ws(' ', n.title, n.body), ' ') from public.contact_information n
    where n.project_id = c.project_id and n.contact_id = c.id))) as search_terms
from public.contacts c;
revoke all on public.contact_directory from public, anon, authenticated;
grant select on public.contact_directory to authenticated;

create function public.touch_related_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.contacts set updated_at = now() where project_id = old.project_id and id = old.contact_id;
  else
    update public.contacts set updated_at = now() where project_id = new.project_id and id = new.contact_id;
  end if;
  return null;
end;
$$;
revoke all on function public.touch_related_contact() from public, anon, authenticated;
create trigger contact_information_touch_card after insert or update or delete on public.contact_information
  for each row execute function public.touch_related_contact();

alter table public.project_documents
  add constraint project_document_project_id_key unique (project_id, id),
  add column contact_sha256 text check (contact_sha256 is null or (contact_id is not null and contact_sha256 ~ '^[0-9a-f]{64}$')),
  add column contact_hidden boolean not null default false,
  add column removal_pending boolean not null default false;
create unique index contact_document_upload_hash_idx on public.project_documents(project_id, contact_sha256) where contact_sha256 is not null;
grant insert (contact_sha256) on public.project_documents to authenticated;

-- Preserve the existing types for all other owners and allow additional safe contact formats.
alter table public.project_documents drop constraint project_document_mime_check;
alter table public.project_documents add constraint project_document_mime_check check (
  mime in ('application/pdf','image/jpeg','image/png') or
  (meeting_id is not null and mime in ('audio/mp4','audio/webm','audio/ogg','audio/mpeg')) or
  (contact_id is not null and mime in ('image/webp','image/heic','image/heif','text/plain'))
);
update storage.buckets set allowed_mime_types = allowed_mime_types || array['image/webp','image/heic','image/heif','text/plain']
where id = 'house-documents';
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'text/plain')
where id = 'house-restore';

create table public.contact_document_links (
  project_id uuid not null,
  contact_id uuid not null,
  document_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (project_id, contact_id, document_id),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete cascade,
  foreign key (project_id, document_id) references public.project_documents(project_id, id) on delete restrict
);
create index contact_document_links_document_idx on public.contact_document_links(project_id, document_id);
alter table public.contact_document_links enable row level security;
revoke all on public.contact_document_links from public, anon, authenticated;
grant select on public.contact_document_links to authenticated;
create policy contact_document_links_admin on public.contact_document_links for select to authenticated
  using (public.is_project_admin(project_id));

create trigger contact_document_link_touch_card after insert or delete on public.contact_document_links
  for each row execute function public.touch_related_contact();
create trigger contact_document_touch_card after update of state, contact_hidden or delete on public.project_documents
  for each row execute function public.touch_related_contact();

create view public.contact_attachments with (security_invoker = true) as
select d.project_id, d.contact_id, d.id, d.original_name, d.mime, d.bytes, d.state, d.created_at, true as owned
from public.project_documents d where d.contact_id is not null and not d.contact_hidden
union all
select l.project_id,l.contact_id,d.id,d.original_name,d.mime,d.bytes,d.state,l.created_at,false
from public.contact_document_links l
join public.project_documents d on d.project_id = l.project_id and d.id = l.document_id
where d.state = 'ready' and not d.removal_pending;
revoke all on public.contact_attachments from public, anon, authenticated;
grant select on public.contact_attachments to authenticated;

create function public.attach_contact_document(p_project uuid, p_contact uuid, p_document uuid, p_sha text, p_size integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  item public.project_documents;
begin
  if not public.is_project_admin(p_project) or not exists (
    select 1 from public.contacts where project_id = p_project and id = p_contact
  ) then return null; end if;
  if p_document is null and (p_sha is null or p_sha !~ '^[0-9a-f]{64}$' or p_size is null) then return null; end if;

  select d.* into item from public.project_documents d
  where d.project_id = p_project and d.state = 'ready' and not d.removal_pending
    and ((p_document is not null and d.id = p_document) or
      (p_document is null and d.bytes = p_size and (d.contact_sha256 = p_sha or exists (
        select 1 from public.archive_assets a where a.project_id = d.project_id and a.source_kind = 'document'
        and a.source_id = d.id and a.eligible and a.sha256 = p_sha
      ))))
  order by (d.contact_id is not distinct from p_contact) desc, d.created_at, d.id limit 1 for update;
  if not found then return null; end if;
  if item.contact_id = p_contact then
    update public.project_documents set contact_hidden = false where id = item.id and contact_hidden;
  else
    insert into public.contact_document_links(project_id,contact_id,document_id)
      values (p_project,p_contact,item.id) on conflict do nothing;
  end if;
  return item.id;
end;
$$;

create function public.detach_contact_document(p_project uuid, p_contact uuid, p_document uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_project_admin(p_project) then return false; end if;
  perform 1 from public.project_documents where project_id = p_project and id = p_document for update;
  if not found then return false; end if;
  update public.project_documents set contact_hidden = true
    where project_id = p_project and id = p_document and contact_id = p_contact and state = 'ready';
  if found then return true; end if;
  delete from public.contact_document_links where project_id = p_project and contact_id = p_contact and document_id = p_document;
  return found;
end;
$$;

-- Serializes removal with attaching another reference before the Storage call.
create function public.prepare_unlinked_document_removal(p_project uuid, p_document uuid, p_cancel boolean)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_project_admin(p_project) then return 'missing'; end if;
  perform 1 from public.project_documents where project_id = p_project and id = p_document for update;
  if not found then return 'missing'; end if;
  if not p_cancel and exists (
    select 1 from public.contact_document_links where project_id = p_project and document_id = p_document
  ) then return 'linked'; end if;
  update public.project_documents set removal_pending = not p_cancel where project_id = p_project and id = p_document;
  return 'ready';
end;
$$;
revoke all on function public.attach_contact_document(uuid,uuid,uuid,text,integer),
  public.detach_contact_document(uuid,uuid,uuid), public.prepare_unlinked_document_removal(uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.attach_contact_document(uuid,uuid,uuid,text,integer),
  public.detach_contact_document(uuid,uuid,uuid), public.prepare_unlinked_document_removal(uuid,uuid,boolean) to authenticated;

create policy linked_contact_document_storage_guard on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'house-documents' or not exists (
  select 1 from public.contact_document_links l
  where name = l.project_id::text || '/' || l.document_id::text || '/document'
));

commit;
