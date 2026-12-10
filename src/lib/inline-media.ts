import 'server-only'
import type { InlineMedia } from './journal-fields'
import type { getProjectAdmin } from './project'
import type { Annotation } from './photo-annotations'
import { isProjectVideo } from './media-fields'
import type { GuestPreviewMime } from './guest-media-fields'

export function inlineMediaItems(photos: { id: string; caption: string; preview_mime?: GuestPreviewMime; original_mime?: string; is_published?: boolean; annotations?: Annotation[] }[],
  guest: { id: string; preview_mime: GuestPreviewMime; original_name?: string; annotations?: Annotation[] }[]): InlineMedia[] {
  return [
    ...photos.map((item, index): InlineMedia => {
      const video = item.preview_mime === 'video/mp4' || isProjectVideo(item.original_mime ?? '')
      return {
        id: item.id, caption: item.caption || `${video ? 'Video' : 'Foto'} ${index + 1}`, kind: video ? 'video' : 'photo',
        shared: item.is_published ?? true, annotations: item.annotations,
      }
    }),
    ...guest.map((item, index): InlineMedia => ({
      id: item.id, caption: item.original_name || `Besuchermedium ${index + 1}`,
      kind: item.preview_mime === 'video/mp4' ? 'guest-video' : 'guest-photo', shared: true, annotations: item.annotations,
    })),
  ]
}

export async function readAdminInlineMedia(access: Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>, day: string) {
  const { client, projectId } = access
  const [photos, guest] = await Promise.all([
    client.from('project_media').select('id, caption, is_published, annotations, original_mime').eq('project_id', projectId).eq('day_id', day)
      .eq('status', 'ready').order('position').order('id').limit(100),
    client.from('approved_guest_media').select('id, preview_mime').eq('project_id', projectId).eq('day_id', day)
      .order('id').limit(100),
  ])
  return { media: inlineMediaItems(photos.data ?? [], guest.data ?? []), error: photos.error || guest.error }
}
