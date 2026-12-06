import 'server-only'
import type { JournalAccess } from './journal'
import { projectSlug } from './project'
import type { Annotation } from './photo-annotations'

export type CasaMedia = {
  id: string; day_id: string | null; day_date: string | null; day_title: string | null
  caption: string; source: 'project' | 'guest'; preview_mime: 'image/webp' | 'video/mp4'
  is_cover: boolean; sort_position: number; is_shared: boolean; has_preview: boolean; annotations: Annotation[]
}
export type CasaCard = {
  day_id: string; cover_id: string | null; cover_source: CasaMedia['source'] | null
  photo_count: number; contribution_count: number; excerpt: string
}

export function readCasaGallery(access: JournalAccess, { day, mime, source, offset, limit }:
  { day: string | null; mime: string | null; source: string | null; offset: number; limit: number }) {
  return access.client.rpc('read_casa_gallery', {
    p_slug: projectSlug, p_secret: access.kind === 'visitor' ? access.secret : null,
    p_day: day, p_kind: mime, p_source: source, p_offset: offset, p_limit: limit,
  })
}

export async function readCasaCards(access: JournalAccess, days: { day_id: string }[]) {
  if (!days.length) return []
  const { data } = await access.client.rpc('read_casa_day_cards', {
    p_slug: projectSlug, p_secret: access.kind === 'visitor' ? access.secret : null, p_days: days.map(({ day_id }) => day_id),
  })
  return data ?? []
}
