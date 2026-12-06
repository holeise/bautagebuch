import { collectRows, download, tableCsv, tableXlsx, textPdf, type ExportTable } from '@/lib/export-files'
import { formatDate } from '@/lib/format'
import { formatMinutes } from '@/lib/helper-fields'
import { groupAttendance, readPublishedAttendance } from '@/lib/helper-attendance'
import { workFilter, workRows } from '@/lib/helper-report'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(request: Request) {
  const access = await requireProjectAdmin()
  const params = new URL(request.url).searchParams
  const format = params.get('format')
  if (format !== 'csv' && format !== 'pdf' && format !== 'xlsx') return new Response(null, { status: 400 })
  if (params.get('historie') === '1') return exportHistoricalWork(access, params, format)

  const filter = workFilter({ helper: params.get('helfer') ?? undefined, day: params.get('bautag') ?? undefined })
  const { client, projectId } = access
  const [profiles, rows] = await Promise.all([
    collectRows((from, to) => {
      let query = client.from('helpers').select('id, name, contact, skills, notes').eq('project_id', projectId)
      if (filter.helper) query = query.eq('id', filter.helper)
      return query.order('name').order('id').range(from, to)
    }),
    readPublishedAttendance(access, filter.helper, filter.day),
  ])
  if (!profiles || !rows) return new Response('Die Helfertage konnten nicht exportiert werden.', { status: 503 })
  const attendance = groupAttendance(rows)
  const people = filter.day ? profiles.filter(({ id }) => attendance.has(id)) : profiles
  const calendar = people.map(({ id, name }) => ({ name, dates: [...(attendance.get(id) ?? [])] }))
  const dates: ExportTable = {
    name: 'Einsatztage', headers: ['Helfer', 'Datum', 'Bautage', 'Angerechnete Helfertage'],
    rows: calendar.flatMap(({ name, dates }) => dates.length
      ? dates.map(([date, days]) => [name, date, days.map(({ day_title }) => day_title).join(' · '), 1])
      : [[name, '', '', 0]]),
  }
  if (format === 'csv') return download(tableCsv(dates), 'text/csv; charset=utf-8', 'casa-del-holei-helfertage.csv')
  if (format === 'pdf') return download(textPdf('Casa del Holei · Helfertage', calendar.map(({ name, dates }) => ({
    title: `${name} · ${dates.length} ${dates.length === 1 ? 'Helfertag' : 'Helfertage'}`,
    lines: dates.map(([date, days]) => `${formatDate(date)} · ${days.map(({ day_title }) => day_title).join(' · ')}`),
  }))), 'application/pdf', 'casa-del-holei-helfertage.pdf')
  return download(await tableXlsx([
    { name: 'Helfertage', headers: ['Name', 'Helfertage', 'Letzter Einsatz'],
      rows: calendar.map(({ name, dates }) => [name, dates.length, dates[0]?.[0] ?? '']) },
    dates,
    { name: 'Helferprofile', headers: ['Name', 'Kontaktdaten', 'Tätigkeiten', 'Notizen'],
      rows: people.map(({ name, contact, skills, notes }) => [name, contact, skills, notes]) },
  ]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'casa-del-holei-helfertage.xlsx')
}

async function exportHistoricalWork(access: Awaited<ReturnType<typeof requireProjectAdmin>>, params: URLSearchParams, format: string) {
  const filter = workFilter({
    month: params.get('monat') ?? undefined, helper: params.get('helfer') ?? undefined, day: params.get('bautag') ?? undefined,
  })
  const rows = await workRows(access, filter)
  if (!rows) return new Response('Die Arbeitszeiten konnten nicht exportiert werden.', { status: 503 })
  const report: ExportTable = {
    name: 'Arbeitszeiten', headers: ['Datum', 'Bautag', 'Helfer', 'Bauphase', 'Gewerk', 'Minuten', 'Stunden', 'Tätigkeit'],
    rows: rows.map((row) => [row.day_date, row.day_title, row.helper_name, row.phase, row.trade, row.minutes, row.minutes / 60, row.activity]),
  }
  if (format === 'csv') return download(tableCsv(report), 'text/csv; charset=utf-8', 'casa-del-holei-stundenarchiv.csv')
  if (format === 'pdf') return download(textPdf('Casa del Holei · Arbeitszeiten', [{
    title: `Gesamtzeit ${formatMinutes(rows.reduce((sum, item) => sum + item.minutes, 0))}`,
    lines: rows.map((row) => `${formatDate(row.day_date)} · ${row.day_title} · ${row.helper_name} · ${formatMinutes(row.minutes)}${row.activity ? ' · ' + row.activity : ''}`),
  }]), 'application/pdf', 'casa-del-holei-stundenarchiv.pdf')

  return download(await tableXlsx([report]),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'casa-del-holei-stundenarchiv.xlsx')
}
