import { archiveToken, boundedArchiveJson } from '@/lib/archive-request'
import { archiveDigestPattern } from '@/lib/archive-storage'
import { isUuid } from '@/lib/journal'
import { archiveIndicators, type ArchiveError, type ArchiveIndicator } from '@/lib/archive-fields'
import { storageService } from '@/lib/supabase/storage-service'

export async function POST(request: Request) {
  const token = archiveToken(request)
  const service = storageService()
  if (!token || !service) return new Response(null, { status: 401 })
  const data = await boundedArchiveJson(request, 1500)
  if (!data || typeof data.id !== 'string' || typeof data.lease !== 'string' || !isUuid(data.id) || !isUuid(data.lease)) {
    return new Response(null, { status: 400 })
  }
  const problem = typeof data.error === 'string' && ['download','checksum','disk','conflict','storage'].includes(data.error)
    ? data.error as ArchiveError : null
  const digest = typeof data.sha256 === 'string' && archiveDigestPattern.test(data.sha256) ? data.sha256 : null
  const cloud = typeof data.cloud === 'string' && archiveIndicators.some((indicator) => indicator === data.cloud) ? data.cloud as ArchiveIndicator : null
  if (!problem && (!digest || !cloud)) return new Response(null, { status: 400 })

  const result = await service.rpc('archive_result', {
    p_secret: token, p_id: data.id, p_lease: data.lease, p_sha: digest, p_cloud: cloud, p_error: problem,
  })
  if (result.error) return new Response(null, { status: 503 })
  return new Response(null, { status: result.data ? 204 : 409 })
}
