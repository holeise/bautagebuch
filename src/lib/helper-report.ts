import 'server-only'
import type { getProjectAdmin } from './project'
import { isUuid } from './journal'
import { isJournalDate } from './journal-fields'
import type { HelperWorkRow } from './helper-fields'

type Admin = Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>
export type WorkFilter = { month?: string; helper?: string; day?: string }
export const helperColumns = 'id, project_id, helper_id, helper_name, day_id, day_date, day_title, phase, trade, minutes, activity'

export function workFilter({ month, helper, day }: WorkFilter): WorkFilter {
  return {
    month: typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) && isJournalDate(month + '-01') ? month : undefined,
    helper: typeof helper === 'string' && isUuid(helper) ? helper : undefined,
    day: typeof day === 'string' && isUuid(day) ? day : undefined,
  }
}

export async function workRows({ client, projectId }: Admin, filter: WorkFilter) {
  const rows: HelperWorkRow[] = []
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    let query = client.from('helper_work_report').select(helperColumns).eq('project_id', projectId)
    if (filter.helper) query = query.eq('helper_id', filter.helper)
    if (filter.day) query = query.eq('day_id', filter.day)
    if (filter.month) {
      const first = new Date(filter.month + '-01T00:00:00Z')
      const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)
      query = query.gte('day_date', filter.month + '-01').lte('day_date', last)
    }
    const result = await query.order('day_date', { ascending: false }).order('id').range(offset, offset + pageSize - 1)
    if (result.error || !result.data) return null
    rows.push(...result.data)
    if (result.data.length < pageSize) return rows
  }
}
