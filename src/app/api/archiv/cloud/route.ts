import { archiveToken, boundedArchiveJson } from '@/lib/archive-request'
import { archiveIndicators, type ArchiveCloudUpdate } from '@/lib/archive-fields'
import { isUuid } from '@/lib/journal'
import { storageService } from '@/lib/supabase/storage-service'

export async function GET(request: Request) {
  const token = archiveToken(request)
  const service = storageService()
  if (!token || !service) return new Response(null, { status: 401 })

  const result = await service.rpc('archive_cloud_checklist', { p_secret: token })
  if (result.error) return new Response(null, { status: 503 })
  if (!result.data) return new Response(null, { status: 401 })
  return Response.json(result.data)
}

function readUpdates(value: unknown): ArchiveCloudUpdate[] | null {
  if (!Array.isArray(value) || value.length > 20) return null
  const ids = new Set<string>()
  const parsed: ArchiveCloudUpdate[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !isUuid(item.id) ||
      !archiveIndicators.includes(item.cloud) || ids.has(item.id.toLowerCase())) return null
    ids.add(item.id.toLowerCase())
    parsed.push({ id: item.id, cloud: item.cloud })
  }
  return parsed
}

export async function POST(request: Request) {
  const token = archiveToken(request)
  const service = storageService()
  if (!token || !service) return new Response(null, { status: 401 })

  const input = await boundedArchiveJson(request, 2100)
  const updates = readUpdates(input?.updates)
  if (!updates) return new Response(null, { status: 400 })
  const result = await service.rpc('archive_report_cloud_status', { p_secret: token, p_updates: updates })
  if (result.error) return new Response(null, { status: 503 })
  return new Response(null, { status: result.data === null ? 401 : 204 })
}
