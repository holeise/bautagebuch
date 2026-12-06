import sharp from 'sharp'
import { isUuid } from '@/lib/journal'
import { getProjectAdmin } from '@/lib/project'
import { getVisitor } from '@/lib/visitor'
import { previewsBucket, projectPreviewFile } from '@/lib/media-fields'
import { resolveWebPreview } from '@/lib/web-preview'
import { storageService } from '@/lib/supabase/storage-service'
import { privateMediaHeaders as headers, streamPrivateMedia } from '@/lib/private-media-response'
import type { GuestPreviewMime } from '@/lib/guest-media-fields'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const missing = () => new Response(null, { status: 404, headers })
  if (!isUuid(id)) return missing()

  const admin = await getProjectAdmin()
  let signedUrl: string | undefined
  let mime: GuestPreviewMime = 'image/webp'
  if (admin.status === 'admin') {
    const { data } = await admin.client.from('project_media').select('original_mime')
      .eq('project_id', admin.projectId).eq('id', id).eq('status', 'ready').maybeSingle()
    if (data) {
      const file = projectPreviewFile(data.original_mime)
      mime = file === 'preview.mp4' ? 'video/mp4' : 'image/webp'
      const result = await admin.client.storage.from(previewsBucket).createSignedUrl(`${admin.projectId}/${id}/${file}`, 30)
      signedUrl = result.data?.signedUrl
    }
  }
  if (!signedUrl) {
    const visitor = await getVisitor()
    if (!visitor) {
      const preview = await resolveWebPreview(id, 'photo')
      signedUrl = preview?.signedUrl
      mime = preview?.mime ?? 'image/webp'
    } else {
      const service = storageService()
      if (visitor.scope === 'upload' || !service) return missing()
      const { data: path } = await visitor.client.rpc('resolve_visitor_preview', { p_secret: visitor.secret, p_media_id: id })
      if (!path) return missing()
      const [projectId, mediaId, filename, trailing] = path.split('/')
      if (!isUuid(projectId) || mediaId !== id || (filename !== 'preview.webp' && filename !== 'preview.mp4') || trailing !== undefined) return missing()
      mime = filename === 'preview.mp4' ? 'video/mp4' : 'image/webp'
      signedUrl = (await service.storage.from(previewsBucket).createSignedUrl(path, 30)).data?.signedUrl
    }
  }
  if (!signedUrl) return missing()
  if (mime === 'video/mp4' || new URL(request.url).searchParams.get('format') !== 'klein') {
    return streamPrivateMedia(request, signedUrl, mime)
  }

  try {
    const source = await fetch(signedUrl, { cache: 'no-store', redirect: 'error', signal: request.signal })
    if (!source.ok || !source.body) return missing()
    const thumbnail = await sharp(Buffer.from(await source.arrayBuffer()), { limitInputPixels: 3_240_000 })
      .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 }).toBuffer()
    return new Response(new Uint8Array(thumbnail), { headers: { ...headers, 'Content-Type': mime } })
  } catch {
    return missing()
  }
}
