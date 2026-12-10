begin;

-- Internal projection: no originals, filenames, storage paths or private records.
create function public.casa_visible_media(p_slug text, p_secret text, p_gallery boolean, p_days uuid[])
returns table(id uuid, day_id uuid, day_date date, day_title text, caption text, source text,
              preview_mime text, is_cover boolean, sort_position integer, is_shared boolean, annotations jsonb, has_preview boolean)
language sql stable security definer set search_path = '' as $$
  with session as (
    select i.project_id, i.scope, i.day_id from public.resolve_visitor(p_secret) i
    join public.projects p on p.id = i.project_id and p.slug = p_slug
    where i.scope in ('day','project')
  ), admin as (
    select p.id from public.projects p
    where p.slug = p_slug and p_secret is null and public.is_project_admin(p.id)
  ), allowed_web as (
    select p.id from public.projects p join public.web_publication w on w.project_id = p.id
    where p.slug = p_slug and w.mode <> 'private' and (not p_gallery or w.show_gallery)
      and p_secret is null and not exists (select 1 from admin)
  )
  select m.id, m.day_id, case when p_gallery then d.day_date else j.day_date end,
    case when p_gallery then d.title else j.title end, m.caption, 'project',
    public.project_preview_mime(m.original_mime), m.is_cover, m.position, m.is_published and j.day_id is not null, m.annotations, m.status = 'ready'
  from admin a join public.project_media m on m.project_id = a.id
  left join public.journal_days d on d.project_id = m.project_id and d.id = m.day_id
  left join public.journal_publications j on j.project_id = m.project_id and j.day_id = m.day_id
  where ((p_gallery and m.status in ('ready','original_only')) or (not p_gallery and m.status = 'ready' and m.is_published and j.day_id is not null))
    and (p_days is null or m.day_id = any(p_days))
  union all
  select m.id, m.day_id, j.day_date, j.title, m.caption, 'project',
    public.project_preview_mime(m.original_mime), m.is_cover, m.position, true, m.annotations, true
  from session i join public.project_media m on m.project_id = i.project_id
  join public.journal_publications j on j.project_id = m.project_id and j.day_id = m.day_id
  where m.status = 'ready' and m.is_published and (i.scope = 'project' or i.day_id = m.day_id)
    and (p_days is null or m.day_id = any(p_days))
  union all
  select m.id, c.day_id, case when p_gallery then d.day_date else j.day_date end,
    case when p_gallery then d.title else j.title end, '', 'guest',
    coalesce(m.preview_mime, public.project_preview_mime(m.original_mime)), false, 0,
    m.state = 'ready' and j.day_id is not null, m.annotations, m.state = 'ready'
  from admin a join public.visitor_contributions c on c.project_id = a.id and c.status = 'approved'
  join public.guest_media m on m.project_id = c.project_id and m.contribution_id = c.id
    and (m.state = 'ready' or (p_gallery and m.state = 'original_only' and m.original_mime like 'image/%'))
  left join public.journal_days d on d.project_id = c.project_id and d.id = c.day_id
  left join public.journal_publications j on j.project_id = c.project_id and j.day_id = c.day_id
  where (p_gallery or j.day_id is not null) and (p_days is null or c.day_id = any(p_days))
  union all
  select m.id, c.day_id, j.day_date, j.title, '', 'guest', m.preview_mime, false, 0, true, m.annotations, true
  from session i join public.visitor_contributions c on c.project_id = i.project_id and c.status = 'approved'
  join public.guest_media m on m.project_id = c.project_id and m.contribution_id = c.id and m.state = 'ready'
  join public.journal_publications j on j.project_id = c.project_id and j.day_id = c.day_id
  where (i.scope = 'project' or i.day_id = c.day_id) and (p_days is null or c.day_id = any(p_days))
  union all
  select m.id, m.day_id, m.day_date, j.title, m.caption, case when m.kind = 'photo' then 'project' else 'guest' end,
    m.preview_mime, m.is_cover, m.position, true, '[]'::jsonb, true
  from allowed_web w join public.web_live_media m on m.project_id = w.id
  join public.web_live_days j on j.project_id = m.project_id and j.day_id = m.day_id
  where (p_days is null or m.day_id = any(p_days))
$$;

create function public.read_casa_gallery(p_slug text, p_secret text, p_day uuid, p_kind text, p_source text, p_offset integer, p_limit integer)
returns table(id uuid, day_id uuid, day_date date, day_title text, caption text, source text,
              preview_mime text, is_cover boolean, sort_position integer, is_shared boolean, annotations jsonb, has_preview boolean)
language sql stable security definer set search_path = '' as $$
  select m.* from public.casa_visible_media(p_slug, p_secret, true,
    case when p_day is not null then array[p_day] end) m
  where (p_kind is null or m.preview_mime = p_kind) and (p_source is null or m.source = p_source)
  order by m.day_date desc nulls last, m.day_id, m.is_cover desc, m.sort_position, m.source, m.id
  offset greatest(0, least(p_offset, 100000)) limit greatest(1, least(p_limit, 49))
$$;

create function public.read_casa_day_cards(p_slug text, p_secret text, p_days uuid[])
returns table(day_id uuid, cover_id uuid, cover_source text, photo_count integer, contribution_count integer, excerpt text)
language sql stable security definer set search_path = '' as $$
  with requested as (
    select distinct x from unnest(p_days[1:100]) x
  ), readable as (
    select d.day_id, d.project_id, d.summary, d.blocks, (p_secret is null and not public.is_project_admin(d.project_id)) as is_web
    from requested r join public.journal_publications d on d.day_id = r.x
    join public.projects p on p.id = d.project_id and p.slug = p_slug
    where (p_secret is not null and exists (
      select 1 from public.resolve_visitor(p_secret) i where i.project_id = d.project_id
      and (i.scope = 'project' or (i.scope = 'day' and i.day_id = d.day_id))
    )) or (p_secret is null and (public.is_project_admin(d.project_id) or exists (
      select 1 from public.web_live_days w where w.project_id = d.project_id and w.day_id = d.day_id
    )))
  ), photos as (
    select m.* from public.casa_visible_media(p_slug, p_secret, false, p_days[1:100]) m
    where m.preview_mime = 'image/webp'
  )
  select d.day_id, cover.id, cover.source,
    (select count(*)::integer from photos m where m.day_id = d.day_id),
    case when d.is_web then (
      select count(distinct g.contribution_id)::integer
      from public.web_live_media m join public.guest_media g on g.id = m.id and g.project_id = m.project_id
      where m.project_id = d.project_id and m.day_id = d.day_id and m.kind = 'guest'
    ) else (
      select count(*)::integer from public.visitor_contributions c
      where c.project_id = d.project_id and c.day_id = d.day_id and c.status = 'approved'
    ) end,
    left(coalesce(nullif(btrim(d.summary), ''), (
      select nullif(btrim(e.block->>'text'), '') from jsonb_array_elements(d.blocks) with ordinality e(block, n)
      where e.block->>'kind' = 'text' and btrim(e.block->>'text') <> '' order by e.n limit 1
    ), ''), 240)
  from readable d
  left join lateral (
    select m.id, m.source from photos m where m.day_id = d.day_id
    order by m.is_cover desc, (m.source = 'project') desc, m.sort_position, m.id limit 1
  ) cover on true
$$;

revoke all on function public.casa_visible_media(text,text,boolean,uuid[]),
  public.read_casa_gallery(text,text,uuid,text,text,integer,integer),
  public.read_casa_day_cards(text,text,uuid[]) from public, anon, authenticated;
grant execute on function public.read_casa_gallery(text,text,uuid,text,text,integer,integer),
  public.read_casa_day_cards(text,text,uuid[]) to anon, authenticated;

commit;
