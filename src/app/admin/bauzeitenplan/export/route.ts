import { collectRows, download, tableXlsx } from '@/lib/export-files'
import { taskStates } from '@/lib/schedule-fields'
import { requireProjectAdmin } from '@/lib/project'

export async function GET() {
  const { client, projectId } = await requireProjectAdmin()
  const [rows, dependencies] = await Promise.all([
    collectRows((from, to) => client.from('project_tasks').select('*')
      .eq('project_id', projectId).order('start_date').order('id').range(from, to)),
    collectRows((from, to) => client.from('task_dependencies').select('task_id, predecessor_id')
      .eq('project_id', projectId).order('task_id').order('predecessor_id').range(from, to)),
  ])
  if (!rows || !dependencies) return new Response('Der Bauzeitenplan konnte nicht exportiert werden.', { status: 503 })
  const incoming = new Map<string, string[]>()
  for (const { task_id, predecessor_id } of dependencies) {
    incoming.set(task_id, [...(incoming.get(task_id) ?? []), predecessor_id])
  }
  const titles = new Map(rows.map((item) => [item.id, item.title]))
  return download(await tableXlsx([{
    name: 'Bauzeitenplan', headers: ['Aufgabe', 'Bauabschnitt', 'Gewerk', 'Soll-Start', 'Soll-Ende', 'Ist-Start', 'Ist-Ende', 'Status',
      'Fortschritt (%)', 'Vorgänger', 'Meilenstein', 'Beschreibung'],
    rows: rows.map((row) => [row.title, row.section, row.trade, row.start_date, row.end_date, row.actual_start ?? '', row.actual_end ?? '',
      taskStates[row.state], row.progress, Array.from(new Set([row.predecessor_id ?? '', ...(incoming.get(row.id) ?? [])]))
        .map((id) => titles.get(id)).filter(Boolean).join(', '), row.milestone ? 'Ja' : '', row.description]),
  }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'hausbau-bauzeitenplan.xlsx')
}
