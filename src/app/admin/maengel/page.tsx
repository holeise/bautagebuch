import Link from 'next/link'
import type { Metadata } from 'next'
import { DefectForm } from '@/components/defect-form'
import { defectStates, priorities, type DefectState, type Priority } from '@/lib/defect-fields'
import { formatDate } from '@/lib/format'
import { requireProjectAdmin } from '@/lib/project'
import { taskChoices } from '@/lib/schedule'

export const metadata: Metadata = { title: 'Mängel' }

export default async function Defects({ searchParams }: { searchParams: Promise<{ status?: string; prioritaet?: string; gewerk?: string; faellig?: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const params = await searchParams
  const state = typeof params.status === 'string' && Object.hasOwn(defectStates, params.status) ? params.status as DefectState : ''
  const priority = typeof params.prioritaet === 'string' && Object.hasOwn(priorities, params.prioritaet) ? params.prioritaet as Priority : ''
  const trade = typeof params.gewerk === 'string' ? params.gewerk.trim().slice(0, 120) : ''
  const overdue = params.faellig === 'on'
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  let query = client.from('defects').select('*').eq('project_id', projectId)
  if (state) query = query.eq('state', state)
  if (priority) query = query.eq('priority', priority)
  if (trade) query = query.eq('trade', trade)
  if (overdue) query = query.lt('due_date', today).not('state', 'in', '(fixed,accepted)')
  const [results, choices] = await Promise.all([
    query.order('due_date', { nullsFirst: false }).order('reported_date', { ascending: false }).order('id'),
    taskChoices(access),
  ])
  return <div className="page-stack">
    <h1>Mängel</h1>
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Mangel erfassen</summary>
      <DefectForm contacts={choices.contacts} tasks={choices.tasks} days={choices.days} />
    </details>
    {(results.error || choices.error) && <p className="notice notice-error" role="alert">Ein Teil der Übersicht konnte nicht geladen werden.</p>}
    <form method="get" className="form-panel section-stack">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="field">Status<select name="status" defaultValue={state}>
          <option value="">Alle Status</option>
          {Object.entries(defectStates).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label className="field">Priorität<select name="prioritaet" defaultValue={priority}>
          <option value="">Alle Prioritäten</option>
          {Object.entries(priorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label className="field">Gewerk<input name="gewerk" defaultValue={trade} maxLength={120} /></label>
      </div>
      <label className="check-field"><input name="faellig" type="checkbox" defaultChecked={overdue} />Nur überfällige Mängel</label>
      <button className="button button-secondary" type="submit">Mängel filtern</button>
    </form>
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Direct download response. */}
    <a className="button button-secondary" href="/admin/maengel/export">Mängelliste als PDF</a>
    {results.data?.length === 0 && <p>Für diesen Filter sind keine Mängel vorhanden.</p>}
    <ol className="grid gap-3 sm:grid-cols-2">{results.data?.map((row) => <li className="form-panel section-stack break-words" key={row.id}>
      <h2><Link href={`/admin/maengel/${row.id}`} className="text-link">{row.title}</Link></h2>
      <p>{defectStates[row.state]} · {priorities[row.priority]} {row.trade && ` · ${row.trade}`}</p>
      <p>Erfasst {formatDate(row.reported_date)}{row.due_date && ` · Frist ${formatDate(row.due_date)}`}</p>
      {row.due_date && row.due_date < today && row.state !== 'fixed' && row.state !== 'accepted' && <p className="notice notice-error">Überfällig</p>}
    </li>)}</ol>
  </div>
}
