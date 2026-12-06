import { defectStates, priorities } from '@/lib/defect-fields'
import { collectRows, download, tableXlsx, textPdf } from '@/lib/export-files'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(request: Request) {
  const { client, projectId } = await requireProjectAdmin()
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
  return download(textPdf(id ? 'Unser Hausbau · Mangel' : 'Unser Hausbau · Mängelliste', rows.map((row) => ({
    title: row.title,
    lines: [
      `${defectStates[row.state]} · ${priorities[row.priority]}${row.trade ? ' · ' + row.trade : ''}`,
      `Erfasst am ${formatDate(row.reported_date)}${row.due_date ? ' · Frist ' + formatDate(row.due_date) : ''}
        ${row.closed_date ? ' · Abschluss ' + formatDate(row.closed_date) : ''}`.trim(),
      ...row.description.split('\n'),
    ],
  }))), 'application/pdf', id ? 'hausbau-mangel.pdf' : 'hausbau-maengelliste.pdf')
}
