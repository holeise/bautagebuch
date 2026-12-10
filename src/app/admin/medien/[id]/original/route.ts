import { requireProjectAdmin } from '@/lib/project'
import { isUuid } from '@/lib/journal'
import { originalsBucket } from '@/lib/media-fields'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!isUuid(id)) return new Response(null, { status: 404, headers })
  const archive = await client.from('archive_assets').select('storage_state')
    .eq('project_id', projectId).eq('source_kind', 'photo').eq('source_id', id).maybeSingle()
  if (archive.error) return new Response(null, { status: 503, headers })
  if (archive.data && archive.data.storage_state !== 'online') return new Response(
    'Dieses Original ist derzeit im iCloud-Archiv. Stelle es unter iCloud & Speicher wieder her.',
    { status: 409, headers },
  )
  const { data: row } = await client.from('project_media').select('original_name')
    .eq('project_id', projectId).eq('id', id).in('status', ['ready', 'original_only']).maybeSingle()
  if (!row) return new Response(null, { status: 404, headers })
  const { data } = await client.storage.from(originalsBucket).createSignedUrl(`${projectId}/${id}/original`, 30, { download: row.original_name })
  if (!data) return new Response(null, { status: 404, headers })
  return new Response(null, { status: 302, headers: { ...headers, Location: data.signedUrl } })
}
