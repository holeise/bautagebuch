import { makeDefectPdf } from '@/lib/defect-pdf'
import { defectStates, priorities } from '@/lib/defect-fields'
import { collectRows, download, tableXlsx } from '@/lib/export-files'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(request: Request) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const params = new URL(request.url).searchParams
  const id = params.get('id')
  if (id && !isUuid(id)) return new Response(null, { status: 404 })
  const rows = await collectRows((from, to) => {
    let query = client.from('defects').select('*').eq('project_id', projectId)
    if (id) query = query.eq('id', id)
    return query.order('reported_date', { ascending: false }).order('id').range(from, to)
  })
  if (!rows) return new Response('Die Mängel konnten nicht exportiert werden.', { status: 503 })
  if (id && !rows.length) return new Response(null, { status: 404 })
  if (params.get('format') === 'xlsx') return download(await tableXlsx([{
    name: 'Mängel', headers: ['Titel', 'Gewerk', 'Status', 'Priorität', 'Erfasst', 'Frist', 'Abschluss', 'Beschreibung'],
    rows: rows.map((row) => [row.title, row.trade, defectStates[row.state], priorities[row.priority],
      row.reported_date, row.due_date ?? '', row.closed_date ?? '', row.description]),
  }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'hausbau-maengel.xlsx')
  try {
    return download(await makeDefectPdf(access, rows, id), 'application/pdf', id ? 'hausbau-mangel.pdf' : 'hausbau-maengelliste.pdf')
  } catch {
    return new Response('Die Mängel oder Bildvorschauen konnten nicht vollständig geladen werden.', { status: 503 })
  }
}
