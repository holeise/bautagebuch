import { download, tableCsv, tableXlsx, textPdf, type ExportTable } from '@/lib/export-files'
import { formatDate } from '@/lib/format'
import { formatMinutes } from '@/lib/helper-fields'
import { workFilter, workRows } from '@/lib/helper-report'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(request: Request) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const params = new URL(request.url).searchParams
  const format = params.get('format')
  if (format !== 'csv' && format !== 'pdf' && format !== 'xlsx') return new Response(null, { status: 400 })
  const filter = workFilter({
    month: params.get('monat') ?? undefined, helper: params.get('helfer') ?? undefined, day: params.get('bautag') ?? undefined,
  })
  const rows = await workRows(access, filter)
  if (!rows) return new Response('Die Arbeitszeiten konnten nicht exportiert werden.', { status: 503 })
  const report: ExportTable = {
    name: 'Arbeitszeiten', headers: ['Datum', 'Bautag', 'Helfer', 'Bauphase', 'Gewerk', 'Minuten', 'Stunden', 'Tätigkeit'],
    rows: rows.map((row) => [row.day_date, row.day_title, row.helper_name, row.phase, row.trade, row.minutes, row.minutes / 60, row.activity]),
  }
  if (format === 'csv') return download(tableCsv(report), 'text/csv; charset=utf-8', 'hausbau-arbeitszeiten.csv')
  if (format === 'pdf') return download(textPdf('Casa del Holei · Arbeitszeiten', [{
    title: `Gesamtzeit ${formatMinutes(rows.reduce((sum, item) => sum + item.minutes, 0))}`,
    lines: rows.map((row) => `${formatDate(row.day_date)} · ${row.day_title} · ${row.helper_name} · ${formatMinutes(row.minutes)}${row.activity ? ' · ' + row.activity : ''}`),
  }]), 'application/pdf', 'hausbau-arbeitszeiten.pdf')

  let query = client.from('helpers').select('name, contact, skills, notes').eq('project_id', projectId).order('name').order('id')
  if (filter.helper) query = query.eq('id', filter.helper)
  else if (filter.day || filter.month) query = query.in('id', [...new Set(rows.map(({ helper_id }) => helper_id))])
  const people = rows.length > 0 || (!filter.day && !filter.month) ? await query : { data: [], error: null }
  if (people.error) return new Response('Die Helferprofile konnten nicht exportiert werden.', { status: 503 })
  const profiles: ExportTable = {
    name: 'Helferprofile', headers: ['Name', 'Kontaktdaten', 'Tätigkeiten', 'Notizen'],
    rows: (people.data ?? []).map((row) => [row.name, row.contact, row.skills, row.notes]),
  }
  return download(await tableXlsx([report, profiles]),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'hausbau-helfer.xlsx')
}
