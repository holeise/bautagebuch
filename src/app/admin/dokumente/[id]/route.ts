import { privateMediaHeaders as headers, streamPrivateMedia } from '@/lib/private-media-response'
import { documentBucket, documentPath } from '@/lib/document-fields'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) return new Response(null, { status: 404, headers })
  const { data: row } = await client.from('project_documents').select('original_name, mime')
    .eq('project_id', projectId).eq('id', id).eq('state', 'ready').maybeSingle()
  if (!row) return new Response(null, { status: 404, headers })
  const view = new URL(request.url).searchParams.get('ansicht') === '1'
  if (view && !row.mime.startsWith('image/') && !row.mime.startsWith('audio/')) return new Response(null, { status: 404, headers })
  const { data } = await client.storage.from(documentBucket)
    .createSignedUrl(documentPath(projectId, id), 30, view ? undefined : { download: row.original_name })
  if (!data) return new Response(null, { status: 404, headers })
  if (view) return streamPrivateMedia(request, data.signedUrl, row.mime)
  return new Response(null, { status: 302, headers: { ...headers, Location: data.signedUrl } })
}
