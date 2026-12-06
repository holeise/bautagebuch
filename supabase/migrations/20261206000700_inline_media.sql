begin;

create or replace function public.valid_journal_blocks(blocks jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(blocks) = 'array' then
    jsonb_array_length(blocks) <= 60 and not exists (
      select 1 from jsonb_array_elements(blocks) b
      where jsonb_typeof(b) <> 'object'
        or (b->>'kind' in ('text', 'heading', 'quote', 'image', 'gallery', 'video')) is not true
        or jsonb_typeof(b->'text') is distinct from 'string'
        or char_length(b->>'text') > 4000
        or case when b->>'kind' in ('image', 'gallery', 'video') then
          case when jsonb_typeof(b->'mediaIds') = 'array' then
            jsonb_array_length(b->'mediaIds') > case when b->>'kind' = 'gallery' then 12 else 1 end
            or exists (select 1 from jsonb_array_elements_text(b->'mediaIds') value
                       where value is null or value !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
          else true end
        else b ? 'mediaIds' end
    ) else false end
$$;

create function public.ensure_inline_media_is_shared() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  block jsonb;
  asset uuid;
begin
  for block in select value from jsonb_array_elements(new.blocks) where value->>'kind' in ('image', 'gallery', 'video')
  loop
    if jsonb_array_length(block->'mediaIds') < 1 then
      raise exception using errcode = '22023', message = 'Inline media must be selected';
    end if;
    for asset in select value::uuid from jsonb_array_elements_text(block->'mediaIds')
    loop
      if not (
        (block->>'kind' <> 'video' and exists (
          select 1 from public.project_media m where m.project_id = new.project_id and m.day_id = new.day_id
            and m.id = asset and m.status = 'ready' and m.is_published
        )) or exists (
          select 1 from public.guest_media m join public.visitor_contributions c
            on c.project_id = m.project_id and c.id = m.contribution_id
          where m.project_id = new.project_id and c.day_id = new.day_id and m.id = asset
            and c.status = 'approved' and m.state = 'ready'
            and m.preview_mime = case when block->>'kind' = 'video' then 'video/mp4' else 'image/webp' end
        )
      ) then
        raise exception using errcode = '22023', message = 'Inline media must be approved and belong to this day';
      end if;
    end loop;
  end loop;
  return new;
end;
$$;
revoke all on function public.ensure_inline_media_is_shared() from public, anon, authenticated;
create trigger journal_inline_media_guard before insert or update on public.journal_publications
  for each row execute function public.ensure_inline_media_is_shared();

commit;
