import { makeBookPdf } from '@/lib/book-pdf'
import { download, tableCsv, tableXlsx } from '@/lib/export-files'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'
import { archiveWorkbook, readProjectArchive } from '@/lib/project-export'
import { makeProjectArchive } from '@/lib/project-zip'

export const maxDuration = 60

export async function GET(request: Request) {
  const access = await requireProjectAdmin()
  const params = new URL(request.url).searchParams
  const format = params.get('format')
  const id = params.get('id')
  const rawPart = params.get('teil')
  const onlineOnly = params.get('online') === '1'
  if (!['zip', 'pdf', 'xlsx', 'csv'].includes(format ?? '') || (id && !isUuid(id)) ||
    (rawPart !== null && !/^\d{1,5}$/.test(rawPart)) || (onlineOnly && (rawPart === null || Number(rawPart) < 1))) return new Response(null, { status: 400 })
  try {
    const project = await readProjectArchive(access)
    if (!project) return new Response('Die Projektdaten konnten nicht vollständig geladen werden.', { status: 503 })
    if (format === 'zip') {
      const part = rawPart === null ? null : Number(rawPart)
      const archive = await makeProjectArchive(access, project, part, request.signal, onlineOnly)
      if (archive === 'restore_required') return new Response(
        'Mindestens ein Original dieses Exports ist nur im iCloud-Archiv oder gerade in Bearbeitung. Stelle es unter iCloud & Speicher wieder her oder lade Teil 0 mit dem Zuordnungsmanifest.',
        { status: 409, headers: { 'Cache-Control': 'private, no-store' } },
      )
      return archive ? download(archive, 'application/zip', `hausbau-archiv${part === null ? '' : '-teil-' + part}${onlineOnly ? '-online' : ''}.zip`)
        : new Response('Dieser Archivteil ist nicht vorhanden.', { status: 404 })
    }
    if (format === 'pdf') {
      const pdf = await makeBookPdf(access, project, id ?? undefined)
      return pdf ? download(pdf, 'application/pdf', id ? 'hausbau-bautag.pdf' : 'hausbau-baubuch.pdf') : new Response(null, { status: 404 })
    }
    const workbook = archiveWorkbook(project)
    if (format === 'csv') return download(tableCsv(workbook[0]), 'text/csv; charset=utf-8', 'hausbau-bautage.csv')
    return download(await tableXlsx(workbook), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'hausbau.xlsx')
  } catch {
    return new Response('Der Export konnte nicht erstellt werden. Verwende bei großen Beständen einzelne Archivteile.', { status: 503 })
  }
}
