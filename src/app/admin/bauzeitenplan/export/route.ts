import { collectRows, download, tableXlsx } from '@/lib/export-files'
import { taskStates } from '@/lib/schedule-fields'
import { requireProjectAdmin } from '@/lib/project'

export async function GET() {
  const { client, projectId } = await requireProjectAdmin()
  const rows = await collectRows((from, to) => client.from('project_tasks').select('*')
    .eq('project_id', projectId).order('start_date').order('id').range(from, to))
  if (!rows) return new Response('Der Bauzeitenplan konnte nicht exportiert werden.', { status: 503 })
  const titles = new Map(rows.map((item) => [item.id, item.title]))
  return download(await tableXlsx([{
    name: 'Bauzeitenplan', headers: ['Aufgabe', 'Bauabschnitt', 'Gewerk', 'Soll-Start', 'Soll-Ende', 'Ist-Start', 'Ist-Ende', 'Status',
      'Fortschritt (%)', 'Vorgänger', 'Meilenstein', 'Beschreibung'],
    rows: rows.map((row) => [row.title, row.section, row.trade, row.start_date, row.end_date, row.actual_start ?? '', row.actual_end ?? '',
      taskStates[row.state], row.progress, titles.get(row.predecessor_id ?? '') ?? '', row.milestone ? 'Ja' : '', row.description]),
  }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'hausbau-bauzeitenplan.xlsx')
}
