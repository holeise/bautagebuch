import { archiveToken } from '@/lib/archive-request'
import { buildArchivePath } from '@/lib/archive-path'
import { hashStoredObject, originalLocation } from '@/lib/archive-storage'
import { storageService } from '@/lib/supabase/storage-service'

export const maxDuration = 60

export async function POST(request: Request) {
  const token = archiveToken(request)
  const service = storageService()
  if (!token || !service) return Response.json({ error: 'Archivzugang fehlt.' }, { status: 401 })

  const claimed = await service.rpc('archive_claim', { p_secret: token }).maybeSingle()
  if (claimed.error) return Response.json({ error: 'Warteschlange vorübergehend nicht verfügbar.' }, { status: 503 })
  const job = claimed.data
  if (!job) return Response.json({ error: 'Archivzugang ungültig oder widerrufen.' }, { status: 401 })
  if (!job.id) return new Response(null, { status: 204 })

  const location = originalLocation(job.project_id, job.source_kind, job.source_id)
  const path = job.proposed_path ?? buildArchivePath(job)
  const bucket = service.storage.from(location.bucket)
  try {
    let digest = job.sha256
    if (!digest) {
      const firstLink = await bucket.createSignedUrl(location.key, 60)
      if (!firstLink.data) throw new Error('Original unavailable')
      digest = await hashStoredObject(firstLink.data.signedUrl, job.original_bytes)
      if (!digest) throw new Error('Original size mismatch')
    }
    const prepared = await service.rpc('archive_prepare', {
      p_secret: token, p_id: job.id, p_lease: job.lease, p_sha: digest, p_path: path,
    })
    if (!prepared.data) return Response.json({ error: 'Der Auftrag ist nicht mehr verfügbar.' }, { status: 409 })
    const signed = await bucket.createSignedUrl(location.key, 90)
    if (!signed.data) throw new Error('Original unavailable')
    return Response.json({ id: job.id, lease: job.lease, path, sha256: digest, bytes: job.original_bytes, url: signed.data.signedUrl })
  } catch {
    await service.rpc('archive_result', {
      p_secret: token, p_id: job.id, p_lease: job.lease, p_sha: null, p_cloud: null, p_error: 'storage',
    })
    return Response.json({ error: 'Das Original ist gerade nicht verfügbar.' }, { status: 503 })
  }
}
