import { privateMediaHeaders as headers, streamPrivateMedia } from '@/lib/private-media-response'
import { documentBucket, documentPath } from '@/lib/document-fields'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) return new Response(null, { status: 404, headers })
  const archive = await client.from('archive_assets').select('storage_state')
    .eq('project_id', projectId).eq('source_kind', 'document').eq('source_id', id).maybeSingle()
  if (archive.error) return new Response(null, { status: 503, headers })
  if (archive.data && archive.data.storage_state !== 'online') return new Response(
    'Dieses Original ist derzeit im iCloud-Archiv. Stelle es unter iCloud & Speicher wieder her.',
    { status: 409, headers },
  )
  const { data: row } = await client.from('project_documents').select('original_name, mime')
    .eq('project_id', projectId).eq('id', id).eq('state', 'ready').maybeSingle()
  if (!row) return new Response(null, { status: 404, headers })
  const query = new URL(request.url).searchParams
  const view = query.get('ansicht') === '1'
  const contactDownload = query.get('kontakt') === '1'
  if (view && !row.mime.startsWith('image/') && !row.mime.startsWith('audio/') &&
      (!contactDownload || !['application/pdf', 'text/plain'].includes(row.mime))) return new Response(null, { status: 404, headers })
  const { data } = await client.storage.from(documentBucket)
    .createSignedUrl(documentPath(projectId, id), 30, view || contactDownload ? undefined : { download: row.original_name })
  if (!data) return new Response(null, { status: 404, headers })
  if (view || contactDownload) {
    const content = await streamPrivateMedia(request, data.signedUrl, row.mime)
    if (!contactDownload || !content.ok) return content
    const safeName = encodeURIComponent(row.original_name).replace(/['()*]/g, (char) => '%' + char.charCodeAt(0).toString(16))
    content.headers.set('Content-Disposition', `${view ? 'inline' : 'attachment'}; filename*=UTF-8''${safeName}`)
    return content
  }
  return new Response(null, { status: 302, headers: { ...headers, Location: data.signedUrl } })
}
