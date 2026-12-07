import 'server-only'
import type { getProjectAdmin } from './project'
import { collectRows } from './export-files'
import { standardContactCategories } from './contact-fields'

type Admin = Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>
export type ContactQuery = { suche?: unknown; gewerk?: unknown; kategorie?: unknown; firma?: unknown; person?: unknown; sort?: unknown }
export type ContactFilter = ReturnType<typeof contactFilter>
const sortKeys = { firma: 'company_sort', person: 'person_sort', gewerk: 'trade_sort', aktuell: 'updated_at' } as const

export function contactFilter(query: ContactQuery) {
  const field = (value: unknown, limit: number) => typeof value === 'string' ? value.trim().slice(0, limit) : ''
  const sort = typeof query.sort === 'string' && Object.hasOwn(sortKeys, query.sort) ? query.sort as keyof typeof sortKeys : 'firma'
  return {
    suche: field(query.suche, 160), gewerk: field(query.gewerk, 120), kategorie: field(query.kategorie, 120),
    firma: field(query.firma, 160), person: field(query.person, 120), sort,
  }
}

export function contactQuery({ client, projectId }: Admin, filter: ContactFilter, ids?: string[]) {
  let query = client.from('contact_directory')
    .select('id, project_id, company, person, trade, category, phone, mobile, email, street, postal_code, city, address, website, notes, search_text, created_at, updated_at')
    .eq('project_id', projectId)
  for (const word of filter.suche.split(/\s+/).filter(Boolean)) query = query.ilike('search_terms', contactSearchPattern(word))
  if (filter.gewerk) query = query.eq('trade', filter.gewerk)
  if (filter.kategorie) query = query.eq('category', filter.kategorie)
  if (filter.firma) query = query.eq('company', filter.firma)
  if (filter.person) query = query.eq('person', filter.person)
  if (ids) query = query.in('id', ids)
  return query.order(sortKeys[filter.sort], { ascending: filter.sort !== 'aktuell', nullsFirst: false }).order('company_sort').order('id')
}

export function contactSearchPattern(term: string) {
  return '%' + term.replace(/[\\%_*]/g, '\\$&') + '%'
}

export async function contactFacets({ client, projectId }: Admin) {
  const rows = await collectRows((from, to) => client.from('contacts').select('trade, category, company, person')
    .eq('project_id', projectId).order('id').range(from, to))
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'))
  return {
    trades: unique(rows?.map(({ trade }) => trade) ?? []),
    categories: unique([...standardContactCategories, ...(rows?.map(({ category }) => category) ?? [])]),
    companies: unique(rows?.map(({ company }) => company) ?? []),
    people: unique(rows?.map(({ person }) => person) ?? []),
  }
}
