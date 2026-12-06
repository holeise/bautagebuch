import { projectSlug } from './project'
import 'server-only'
import { journalCardFields, journalPublishedFields } from './journal-fields'
import { getReadingAccess, getVisitor } from './visitor'

type Access = NonNullable<Awaited<ReturnType<typeof getReadingAccess>>>
export type JournalAccess = Access | (NonNullable<Awaited<ReturnType<typeof getVisitor>>> & { kind: 'visitor'; scope: 'day' })

export async function getJournalAccess(): Promise<JournalAccess | null> {
  const [access, visitor] = await Promise.all([getReadingAccess(), getVisitor()])
  if (access) return access
  if (visitor?.scope === 'day') return { ...visitor, kind: 'visitor', scope: 'day' }
  return null
}

export const isUuid = (value: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)

export async function readDays(access: JournalAccess, { before = null, after = null, offset = 0, limit = 30, search = null, phase = null, trade = null }:
  { before?: string | null; after?: string | null; offset?: number; limit?: number; search?: string | null; phase?: string | null; trade?: string | null } = {}) {
  if (access.kind === 'visitor') {
    return access.client.rpc('read_visitor_days', {
      p_secret: access.secret, p_day_id: null, p_before: before, p_after: after, p_offset: offset, p_limit: limit, p_query: search, p_phase: phase, p_trade: trade,
    })
  }
  if (access.kind === 'public') return access.client.rpc('read_web_days', {
    p_slug: projectSlug, p_before: before, p_after: after, p_offset: offset, p_limit: limit, p_query: search, p_phase: phase, p_trade: trade,
  })
  let query = access.client.from('journal_publications').select(journalCardFields).eq('project_id', access.projectId)
  if (before) query = query.lte('day_date', before)
  if (after) query = query.gte('day_date', after)
  if (search) query = query.ilike('title', '%' + search.replace(/[\\%_*]/g, '\\$&') + '%')
  if (phase) query = query.eq('phase', phase)
  if (trade) query = query.eq('trade', trade)
  return query.order('day_date', { ascending: false }).order('day_id').range(offset, offset + limit - 1)
}

export async function readDay(access: JournalAccess, id: string) {
  if (access.kind === 'visitor') {
    return access.client.rpc('read_visitor_day', { p_secret: access.secret, p_day_id: id }).maybeSingle()
  }
  if (access.kind === 'public') return access.client.rpc('read_web_day', { p_slug: projectSlug, p_day: id }).maybeSingle()
  return access.client.from('journal_publications').select(journalPublishedFields)
    .eq('project_id', access.projectId).eq('day_id', id).maybeSingle()
}

export async function countDays(access: Access) {
  if (access.kind === 'visitor') {
    const { data } = await access.client.rpc('count_visitor_days', { p_secret: access.secret })
    return data
  }
  if (access.kind === 'public') return (await access.client.rpc('web_counts', { p_slug: projectSlug }).maybeSingle()).data?.days ?? null
  const { count } = await access.client.from('journal_publications')
    .select('day_id', { count: 'exact', head: true }).eq('project_id', access.projectId)
  return count
}
