import 'server-only'
import type { getProjectAdmin } from './project'
import { collectRows } from './export-files'
import type { AttendanceChoices, HelperAttendanceRow } from './helper-fields'

type Admin = Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>

export function readHelperChoices({ client, projectId }: Admin) {
  return collectRows((from, to) => client.from('helpers').select('id, name, is_active').eq('project_id', projectId)
    .order('name').order('id').range(from, to))
}

export async function readDayHelperChoices(access: Admin, day?: string): Promise<AttendanceChoices | null> {
  const { client, projectId } = access
  const [helpers, assigned] = await Promise.all([
    readHelperChoices(access),
    day ? collectRows((from, to) => client.from('helper_attendance').select('helper_id').eq('project_id', projectId)
      .eq('day_id', day).order('helper_id').range(from, to)) : [],
  ])
  if (!helpers || !assigned) return null
  return { helpers, selected: assigned.map(({ helper_id }) => helper_id).sort() }
}

export function readPublishedAttendance({ client, projectId }: Admin, helperId?: string, dayId?: string) {
  return collectRows((from, to) => {
    let query = client.from('helper_attendance_report').select('project_id, helper_id, day_id, day_date, day_title')
      .eq('project_id', projectId)
    if (helperId) query = query.eq('helper_id', helperId)
    if (dayId) query = query.eq('day_id', dayId)
    return query.order('day_date', { ascending: false }).order('day_id').order('helper_id').range(from, to)
  })
}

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
  return people
}
