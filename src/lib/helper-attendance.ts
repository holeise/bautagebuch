import 'server-only'
import type { getProjectAdmin } from './project'
import { collectRows } from './export-files'
import { sumHours, type AttendanceChoices, type HelperAttendanceRow } from './helper-fields'

type Admin = Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>

export function readHelperChoices({ client, projectId }: Admin) {
  return collectRows((from, to) => client.from('helpers').select('id, name, is_active').eq('project_id', projectId)
    .order('name').order('id').range(from, to))
}

export async function readDayHelperChoices(access: Admin, day: string): Promise<AttendanceChoices | null> {
  const { client, projectId } = access
  let hoursAvailable = true
  const [helpers, assigned] = await Promise.all([
    readHelperChoices(access),
    collectRows(async (from, to) => {
      const read = <Columns extends 'helper_id,hours' | 'helper_id'>(columns: Columns) =>
        client.from('helper_attendance').select(columns).eq('project_id', projectId)
          .eq('day_id', day).order('helper_id').range(from, to)
      const result = await read('helper_id,hours')
      if (result.error?.code !== '42703') return result
      hoursAvailable = false
      const legacy = await read('helper_id')
      return { data: legacy.data?.map((row) => ({ ...row, hours: null })) ?? null, error: legacy.error }
    }),
  ])
  if (!helpers || !assigned) return null
  return { helpers, selected: Object.fromEntries(assigned.map(({ helper_id, hours }) => [helper_id, hours])), hoursAvailable }
}

export function readPublishedAttendance({ client, projectId }: Admin, helperId?: string, dayId?: string) {
  const fields = 'project_id,helper_id,day_id,day_date,day_title'
  return collectRows<HelperAttendanceRow>(async (from, to) => {
    function read<Columns extends typeof fields | `${typeof fields},hours`>(columns: Columns) {
      let query = client.from('helper_attendance_report').select(columns).eq('project_id', projectId)
      if (helperId) query = query.eq('helper_id', helperId)
      if (dayId) query = query.eq('day_id', dayId)
      return query.order('day_date', { ascending: false }).order('day_id').order('helper_id').range(from, to)
    }
    const result = await read(`${fields},hours`)
    if (result.error?.code !== '42703') return result
    const legacy = await read(fields)
    return { data: legacy.data?.map((row) => ({ ...row, hours: null })) ?? null, error: legacy.error }
  })
}

export type AttendanceDate = { days: HelperAttendanceRow[] } & ReturnType<typeof sumHours>

export function groupAttendance(rows: HelperAttendanceRow[]) {
  const people = new Map<string, Map<string, HelperAttendanceRow[]>>()
  for (const row of rows) {
    let dates = people.get(row.helper_id)
    if (!dates) {
      dates = new Map()
      people.set(row.helper_id, dates)
    }
    const items = dates.get(row.day_date) ?? []
    items.push(row)
    dates.set(row.day_date, items)
  }
  return new Map([...people].map(([id, dates]) => [id, {
    dates: new Map<string, AttendanceDate>([...dates].map(([date, days]) => [
      date, { days, ...sumHours(days.map(({ hours }) => hours)) },
    ])),
    latest: dates.keys().next().value as string | undefined,
    ...sumHours([...dates.values()].flatMap((days) => days.map(({ hours }) => hours))),
  }]))
}
