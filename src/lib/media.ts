import { projectSlug } from './project'
import 'server-only'
import type { Annotation } from './photo-annotations'
import type { JournalAccess } from './journal'

export async function readMedia(access: JournalAccess, { day = null, offset = 0, limit = 24 }:
  { day?: string | null; offset?: number; limit?: number } = {}) {
  if (access.kind === 'visitor') {
    const response = await access.client.rpc('read_visitor_media', {
      p_secret: access.secret, p_day_id: day, p_media_id: null, p_offset: offset, p_limit: limit,
    })
    if (!response.data?.length) return response
    const { data } = await access.client.rpc('read_visitor_photo_annotations', {
      p_secret: access.secret, p_ids: response.data.map(({ id }) => id),
    })
    const byId = new Map(data?.map((row) => [row.id, row.annotations]))
    return { ...response, data: response.data.map((item) => ({ ...item, annotations: byId.get(item.id) })) }
  }
  if (access.kind === 'public') {
    return access.client.rpc('read_web_media', { p_slug: projectSlug, p_day: day, p_kind: 'photo', p_offset: offset, p_limit: limit })
  }
  let query = access.client.from('published_media').select('id, day_id, caption, is_cover, annotations, preview_mime').eq('project_id', access.projectId)
  if (day) query = query.eq('day_id', day)
  return query.order('day_date', { ascending: false }).order('is_cover', { ascending: false })
    .order('position').order('id').range(offset, offset + limit - 1)
}

export async function countMedia(access: JournalAccess) {
  if (access.kind === 'visitor') {
    const { data } = await access.client.rpc('count_visitor_media', { p_secret: access.secret })
    return data
  }
  if (access.kind === 'public') return (await access.client.rpc('web_counts', { p_slug: projectSlug }).maybeSingle()).data?.photos ?? null
  const { count } = await access.client.from('published_media').select('id', { count: 'exact', head: true }).eq('project_id', access.projectId)
  return count
}


export async function readGuestGallery(access: JournalAccess, offset: number, limit: number) {
  if (access.kind === 'visitor') {
    const response = await access.client.rpc('visitor_guest_gallery', { p_secret: access.secret, p_offset: offset, p_limit: limit })
    return { ...response, data: await addGuestAnnotations(access, response.data) }
  }
  if (access.kind === 'public') return readWebGuestMedia(access, null, offset, limit)
  return access.client.from('guest_gallery').select('id, day_id, preview_mime').eq('project_id', access.projectId)
    .order('day_date', { ascending: false }).order('id').range(offset, offset + limit - 1)
}

export async function countGuestGallery(access: JournalAccess) {
  if (access.kind === 'visitor') {
    const { data } = await access.client.rpc('count_visitor_guest_gallery', { p_secret: access.secret })
    return data
  }
  if (access.kind === 'public') return (await access.client.rpc('web_counts', { p_slug: projectSlug }).maybeSingle()).data?.guests ?? null
  const { count } = await access.client.from('guest_gallery').select('id', { count: 'exact', head: true }).eq('project_id', access.projectId)
  return count
}

export function readWebGuestMedia(access: Extract<JournalAccess, { kind: 'public' }>, day: string | null, offset = 0, limit = 100) {
  return access.client.rpc('read_web_media', { p_slug: projectSlug, p_day: day, p_kind: 'guest', p_offset: offset, p_limit: limit })
}

export async function addGuestAnnotations<T extends { id: string }>(access: Extract<JournalAccess, { kind: 'visitor' }>, rows: T[] | null) {
  if (!rows?.length) return rows
  const { data } = await access.client.rpc('read_guest_annotations', { p_secret: access.secret, p_ids: rows.map(({ id }) => id) })
  const marks = new Map<string, Annotation[]>(data?.map((row) => [row.id, row.annotations]))
  return rows.map((row) => ({ ...row, annotations: marks.get(row.id) }))
}
