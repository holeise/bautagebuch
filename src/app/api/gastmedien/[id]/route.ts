import { privateThumbnail } from '@/lib/private-thumbnail'
import { privateMediaHeaders as headers, streamPrivateMedia } from '@/lib/private-media-response'
import { isUuid } from '@/lib/journal'
import { getProjectAdmin } from '@/lib/project'
import { storageService } from '@/lib/supabase/storage-service'
import { resolveWebPreview } from '@/lib/web-preview'
import { getVisitor } from '@/lib/visitor'
import { guestOriginals, guestPreviews, pathForGuestAsset, type GuestPreviewMime } from '@/lib/guest-media-fields'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const missing = () => new Response(null, { status: 404, headers })
  if (!isUuid(id)) return missing()
  const query = new URL(request.url).searchParams
  const audio = query.get('anhoeren') === '1'
  const original = audio || query.get('original') === '1'

  let signedUrl: string | undefined
  let mime: GuestPreviewMime | null = null
  const admin = await getProjectAdmin()
  if (admin.status === 'admin') {
    const { data: asset } = await admin.client.from('guest_media').select('original_name, original_mime, preview_mime, state')
      .eq('project_id', admin.projectId).eq('id', id).maybeSingle()
    if (asset && original && (asset.state === 'ready' || asset.state === 'original_only')) {
      const archive = await admin.client.from('archive_assets').select('storage_state')
        .eq('project_id', admin.projectId).eq('source_kind', 'guest').eq('source_id', id).maybeSingle()
      if (archive.error) return new Response(null, { status: 503, headers })
      if (archive.data && archive.data.storage_state !== 'online') return new Response(
        'Dieses Original ist derzeit im iCloud-Archiv. Stelle es unter iCloud & Speicher wieder her.', { status: 409, headers },
      )
      if (audio && !asset.original_mime.startsWith('audio/')) return missing()
      const file = await admin.client.storage.from(guestOriginals)
        .createSignedUrl(pathForGuestAsset(admin.projectId, id, 'original'), 30, audio ? undefined : { download: asset.original_name })
      if (audio && file.data) return streamPrivateMedia(request, file.data.signedUrl, asset.original_mime)
      return file.data ? new Response(null, { status: 302, headers: { ...headers, Location: file.data.signedUrl } }) : missing()
    }
    if (!original && asset?.state === 'ready' && asset.preview_mime) {
      mime = asset.preview_mime
      const result = await admin.client.storage.from(guestPreviews)
        .createSignedUrl(pathForGuestAsset(admin.projectId, id, 'preview'), 30)
      signedUrl = result.data?.signedUrl
    }
  }

  if (original) return missing()
  if (!signedUrl) {
    const guest = await getVisitor()
    const service = storageService()
    if (!guest) {
      const publicPreview = await resolveWebPreview(id, 'guest')
      signedUrl = publicPreview?.signedUrl
      mime = publicPreview?.mime ?? null
    } else {
      if (guest.scope === 'upload' || !service) return missing()
      const { data: asset } = await guest.client.rpc('read_visitor_guest_media', {
        p_secret: guest.secret, p_day_id: null, p_asset: id,
      }).maybeSingle()
      if (!asset || asset.id !== id || !isUuid(asset.project_id)) return missing()
      mime = asset.preview_mime
      const result = await service.storage.from(guestPreviews)
        .createSignedUrl(pathForGuestAsset(asset.project_id, id, 'preview'), 30)
      signedUrl = result.data?.signedUrl
    }
  }
  if (!signedUrl || (mime !== 'image/webp' && mime !== 'video/mp4')) return missing()

  return mime === 'image/webp' && query.get('format') === 'klein'
    ? privateThumbnail(request, signedUrl) : streamPrivateMedia(request, signedUrl, mime)
}
