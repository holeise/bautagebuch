import { isUuid } from '@/lib/journal'
import { getProjectAdmin } from '@/lib/project'
import { storageService } from '@/lib/supabase/storage-service'
import { getVisitor } from '@/lib/visitor'
import { guestOriginals, guestPreviews, pathForGuestAsset, type GuestPreviewMime } from '@/lib/guest-media-fields'

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const missing = () => new Response(null, { status: 404, headers })
  if (!isUuid(id)) return missing()
  const original = new URL(request.url).searchParams.get('original') === '1'

  let signedUrl: string | undefined
  let mime: GuestPreviewMime | null = null
  const admin = await getProjectAdmin()
  if (admin.status === 'admin') {
    const { data: asset } = await admin.client.from('guest_media').select('original_name, preview_mime, state')
      .eq('project_id', admin.projectId).eq('id', id).maybeSingle()
    if (asset && original && (asset.state === 'ready' || asset.state === 'original_only')) {
      const file = await admin.client.storage.from(guestOriginals)
        .createSignedUrl(pathForGuestAsset(admin.projectId, id, 'original'), 30, { download: asset.original_name })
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
    if (!guest || guest.scope === 'upload' || !service) return missing()
    const { data: asset } = await guest.client.rpc('read_visitor_guest_media', {
      p_secret: guest.secret, p_day_id: null, p_asset: id,
    }).maybeSingle()
    if (!asset || asset.id !== id || !isUuid(asset.project_id)) return missing()
    mime = asset.preview_mime
    const result = await service.storage.from(guestPreviews)
      .createSignedUrl(pathForGuestAsset(asset.project_id, id, 'preview'), 30)
    signedUrl = result.data?.signedUrl
  }
  if (!signedUrl || (mime !== 'image/webp' && mime !== 'video/mp4')) return missing()

  const range = request.headers.get('range')
  if (range && !/^bytes=(?:\d{1,10}-\d{0,10}|-\d{1,10})$/.test(range)) {
    return new Response(null, { status: 416, headers })
  }
  try {
    const upstream = await fetch(signedUrl, {
      headers: range ? { Range: range } : undefined,
      cache: 'no-store', redirect: 'error', signal: request.signal,
    })
    if (!upstream.ok || !upstream.body) return missing()
    const result = new Headers({ ...headers, 'Content-Type': mime })
    for (const header of ['Accept-Ranges', 'Content-Range', 'Content-Length']) {
      const value = upstream.headers.get(header)
      if (value) result.set(header, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers: result })
  } catch {
    return missing()
  }
}
