import 'server-only'
import { isUuid } from './journal'
import { projectSlug } from './project'
import { guestPreviews, pathForGuestAsset } from './guest-media-fields'
import { previewsBucket } from './media-fields'
import { storageService } from './supabase/storage-service'

export async function resolveWebPreview(id: string, kind: 'guest' | 'photo') {
  const service = storageService()
  if (!service) return null
  const { data } = await service.rpc('resolve_web_preview', { p_slug: projectSlug, p_id: id, p_kind: kind }).maybeSingle()
  if (!data || !isUuid(data.project_id)) return null
  const path = kind === 'guest' ? pathForGuestAsset(data.project_id, id, 'preview') : `${data.project_id}/${id}/${data.preview_mime === 'video/mp4' ? 'preview.mp4' : 'preview.webp'}`
  const { data: signed } = await service.storage.from(kind === 'guest' ? guestPreviews : previewsBucket).createSignedUrl(path, 30)
  return signed && { signedUrl: signed.signedUrl, mime: data.preview_mime }
}
