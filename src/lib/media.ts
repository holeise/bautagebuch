import 'server-only'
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
  let query = access.client.from('published_media').select('id, day_id, caption, is_cover, annotations').eq('project_id', access.projectId)
  if (day) query = query.eq('day_id', day)
  return query.order('day_date', { ascending: false }).order('is_cover', { ascending: false })
    .order('position').order('id').range(offset, offset + limit - 1)
}

export async function countMedia(access: JournalAccess) {
  if (access.kind === 'visitor') {
    const { data } = await access.client.rpc('count_visitor_media', { p_secret: access.secret })
    return data
  }
  const { count } = await access.client.from('published_media').select('id', { count: 'exact', head: true }).eq('project_id', access.projectId)
  return count
}
