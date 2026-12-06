begin;
create table public.project_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  contact_id uuid,
  position_id uuid,
  entry_id uuid,
  original_name text not null check (char_length(btrim(original_name)) between 1 and 200),
  mime text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  bytes integer not null check (bytes between 1 and 12582912),
  state text not null default 'pending' check (state in ('pending','ready')),
  created_at timestamptz not null default now(),
  foreign key (project_id, contact_id) references public.contacts(project_id, id) on delete restrict,
  foreign key (project_id, position_id) references public.budget_positions(project_id, id) on delete restrict,
  foreign key (project_id, position_id, entry_id) references public.budget_entries(project_id, position_id, id) on delete restrict,
  check (num_nonnulls(contact_id, position_id) = 1),
  check (entry_id is null or position_id is not null)
);
create index project_documents_contact_idx on public.project_documents(project_id, contact_id);
create index project_documents_position_idx on public.project_documents(project_id, position_id, entry_id);

alter table public.project_documents enable row level security;
revoke all on public.project_documents from public, anon, authenticated;
grant select, delete on public.project_documents to authenticated;
grant insert (id, project_id, contact_id, position_id, entry_id, original_name, mime, bytes),
  update (state) on public.project_documents to authenticated;
create policy project_documents_admin on public.project_documents to authenticated
  using (public.is_project_admin(project_id)) with check (public.is_project_admin(project_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('house-documents','house-documents',false,12582912,array['application/pdf','image/jpeg','image/png']);

create policy project_document_storage_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'house-documents' and exists (
    select 1 from public.project_documents d where name = d.project_id::text || '/' || d.id::text || '/document' and d.state = 'pending'
  )
);
create policy project_document_storage_read on storage.objects for select to authenticated using (
  bucket_id = 'house-documents' and exists (
    select 1 from public.project_documents d where name = d.project_id::text || '/' || d.id::text || '/document'
  )
);
create policy project_document_storage_delete on storage.objects for delete to authenticated using (
  bucket_id = 'house-documents' and exists (
    select 1 from public.project_documents d where name = d.project_id::text || '/' || d.id::text || '/document'
  )
);
commit;
