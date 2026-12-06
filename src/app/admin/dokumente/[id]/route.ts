import { documentBucket, documentPath } from '@/lib/document-fields'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!isUuid(id)) return new Response(null, { status: 404, headers })
  const { data: row } = await client.from('project_documents').select('original_name')
    .eq('project_id', projectId).eq('id', id).eq('state', 'ready').maybeSingle()
  if (!row) return new Response(null, { status: 404, headers })
  const { data } = await client.storage.from(documentBucket)
    .createSignedUrl(documentPath(projectId, id), 30, { download: row.original_name })
  if (!data) return new Response(null, { status: 404, headers })
  return new Response(null, { status: 302, headers: { ...headers, Location: data.signedUrl } })
}
