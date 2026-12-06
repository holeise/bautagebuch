import Link from 'next/link'
import type { Metadata } from 'next'
import { TaskForm } from '@/components/task-form'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { isJournalDate } from '@/lib/journal-fields'
import { requireProjectAdmin } from '@/lib/project'
import { taskChoices } from '@/lib/schedule'
import { taskStates } from '@/lib/schedule-fields'

export const metadata: Metadata = { title: 'Bauzeitenplan' }

const berlinDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' })
const milliseconds = 86400000

export default async function Schedule({ searchParams }: { searchParams: Promise<{ ansicht?: string; monat?: string; besprechung?: string; tag?: string; zeitraum?: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const params = await searchParams
  const mode = params.ansicht === 'kalender' || params.ansicht === 'zeitstrahl' ? params.ansicht : 'liste'
  const today = berlinDate.format(new Date())
  const month = typeof params.monat === 'string' && isJournalDate(params.monat + '-01') ? params.monat : today.slice(0, 7)
  const meeting = typeof params.besprechung === 'string' && isUuid(params.besprechung) ? params.besprechung : ''
  const focused = typeof params.tag === 'string' && isJournalDate(params.tag) && params.tag.startsWith(month + '-')
    ? params.tag : (today.startsWith(month + '-') ? today : month + '-01')
  const months = mode === 'zeitstrahl' && params.zeitraum === '3' ? 3 : 1
  const first = new Date(month + '-01T00:00:00Z')
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + months, 0))
  const length = Math.round((last.getTime() - first.getTime()) / milliseconds) + 1
  const title = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const isoEnd = last.toISOString().slice(0, 10)
  let query = client.from('project_tasks').select('*').eq('project_id', projectId)
  if (meeting) query = query.eq('meeting_id', meeting)
  if (mode !== 'liste') query = query.lte('start_date', isoEnd).gte('end_date', month + '-01')
  const [result, choices, dependencies] = await Promise.all([
    query.order('start_date').order('title').order('id').limit(300),
    taskChoices(access),
    client.from('task_dependencies').select('task_id, predecessor_id').eq('project_id', projectId).limit(1000),
  ])
  const tasks = result.data ?? []
  const startsAt = (date: string) => Math.round((Date.parse(date) - first.getTime()) / milliseconds)
  function viewLink(changes: Record<string, string>) {
    return '?' + new URLSearchParams({ ansicht: mode, monat: month, zeitraum: String(months), besprechung: meeting, ...changes })
  }
  const taskTitles = new Map(choices.tasks.map(({ id, title }) => [id, title]))

  return <div className="page-stack">
    <h1>Bauzeitenplan</h1>
    <details className="form-panel" open={Boolean(meeting)}>
      <summary className="cursor-pointer min-h-11 font-semibold">Neue Aufgabe oder Meilenstein</summary>
      <TaskForm {...choices} meeting={meeting || undefined} />
    </details>
    {(result.error || choices.error || dependencies.error) && <p className="notice notice-error" role="alert">Ein Teil des Bauzeitenplans konnte nicht geladen werden.</p>}
    <form method="get" className="form-panel section-stack">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="field">Ansicht<select name="ansicht" defaultValue={mode}>
          <option value="liste">Liste</option><option value="kalender">Kalender</option><option value="zeitstrahl">Zeitstrahl</option>
        </select></label>
        <label className="field">Monat für Kalender und Zeitstrahl<input name="monat" type="month" defaultValue={month} /></label>
        <label className="field">Besprechung<select name="besprechung" defaultValue={meeting}>
          <option value="">Alle Aufgaben</option>
          {choices.meetings.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select></label>
      </div>
      <label className="field">Zeitraum im Zeitstrahl<select name="zeitraum" defaultValue={String(months)}>
        <option value="1">Ein Monat</option><option value="3">Drei Monate</option>
      </select></label>
      <button className="button button-secondary" type="submit">Ansicht aktualisieren</button>
    </form>
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Direct XLSX response. */}
    <a className="button button-secondary" href="/admin/bauzeitenplan/export">Bauzeitenplan als XLSX</a>
    {tasks.length === 0 && !result.error && <p>Für diese Ansicht sind keine Aufgaben vorhanden.</p>}
    {mode !== 'liste' && <nav aria-label="Zeitraum wechseln" className="flex flex-wrap gap-3">
      {[-1, 1].map((shift) => {
        const next = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + shift * months, 1)).toISOString().slice(0, 7)
        return isJournalDate(next + '-01') && <a className="button button-secondary" key={shift} href={viewLink({ monat: next })}>
          {shift < 0 ? 'Vorheriger Zeitraum' : 'Nächster Zeitraum'}
        </a>
      })}
    </nav>}
    {mode === 'kalender' && <section className="form-panel section-stack">
      <h2>{title.format(first)}</h2>
      <div className="grid grid-cols-7 gap-1">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => <span className="text-center font-semibold" key={day}>{day}</span>)}
        {Array.from({ length: (first.getUTCDay() + 6) % 7 }, (_, index) => <span key={index} aria-hidden />)}
        {Array.from({ length }, (_, index) => {
          const date = month + '-' + String(index + 1).padStart(2, '0')
          const scheduled = tasks.filter((task) => task.start_date <= date && task.end_date >= date)
          return <a key={date} className={date === focused ? 'button min-h-14 justify-center p-0 text-center' : 'panel min-h-14 block p-1 text-center'}
            href={viewLink({ tag: date }) + '#kalendertag'} aria-current={date === focused ? 'date' : undefined}
            aria-label={`${formatDate(date)}, ${scheduled.length} laufende Aufgaben`}>
            <span><time dateTime={date}>{index + 1}</time>{scheduled.length > 0 && <span className="block text-xs">{scheduled.length}</span>}</span>
          </a>
        })}
      </div>
      <div id="kalendertag" className="section-stack">
        <h3>Aufgaben am {formatDate(focused)}</h3>
        <ul className="section-stack">{tasks.filter((task) => task.start_date <= focused && task.end_date >= focused)
          .map((task) => <li key={task.id}>
            <Link className="text-link" href={`/admin/bauzeitenplan/${task.id}`}>{task.title}</Link> · {taskStates[task.state]}
          </li>)}</ul>
        {!tasks.some((task) => task.start_date <= focused && task.end_date >= focused) && <p>Für diesen Tag ist keine Aufgabe eingeplant.</p>}
      </div>
    </section>}
    {mode === 'zeitstrahl' && <h2>{title.format(first)}{months > 1 ? ' – ' + title.format(last) : ''}</h2>}
    {mode === 'zeitstrahl' && tasks.length > 0 && <ul className="form-panel section-stack" aria-label="Zeitstrahl mit Soll- und Ist-Terminen">
      {tasks.map((task) => {
        const begin = Math.max(0, startsAt(task.start_date))
        const duration = Math.min(length, startsAt(task.end_date) + 1) - begin
        const actualBegin = task.actual_start ? Math.max(0, startsAt(task.actual_start)) : null
        const actualFinish = task.actual_end ?? (task.actual_start ? today : null)
        const actualDuration = actualBegin !== null && actualFinish ? Math.min(length, startsAt(actualFinish) + 1) - actualBegin : 0
        return <li key={task.id}>
          <Link className="text-link" href={`/admin/bauzeitenplan/${task.id}`}>{task.title}</Link>
          <div className="relative my-2 h-6 rounded bg-[var(--color-line)]" aria-hidden="true">
            <div className="absolute h-full rounded bg-[#874730]" style={{ left: `${100 * begin / length}%`, width: `${100 * duration / length}%` }} />
          </div>
          {actualBegin !== null && actualDuration > 0 && <div className="relative my-2 h-3 rounded bg-[var(--color-line)]" aria-hidden="true">
            <div className="absolute h-full rounded bg-[#47614f]" style={{ left: `${100 * actualBegin / length}%`, width: `${100 * actualDuration / length}%` }} />
          </div>}
          <p>Soll {formatDate(task.start_date)} – {formatDate(task.end_date)}</p>
          {task.actual_start && <p>Ist {formatDate(task.actual_start)} – {task.actual_end ? formatDate(task.actual_end) : 'laufend'}</p>}
        </li>
      })}
    </ul>}
    <ol className="section-stack">{tasks.map((task) => {
      const delayed = task.actual_end ? task.actual_end > task.end_date : task.state !== 'done' && task.end_date < today
      const predecessors = Array.from(new Set([task.predecessor_id, ...(dependencies.data ?? []).filter(({ task_id }) => task_id === task.id)
        .map(({ predecessor_id }) => predecessor_id)])).filter((value): value is string => value !== null)
      return <li className="form-panel section-stack" key={task.id}>
        <h2><Link className="text-link" href={`/admin/bauzeitenplan/${task.id}`}>{task.title}</Link></h2>
        <p>{taskStates[task.state]} · {task.progress} % {task.milestone && '· Meilenstein'} {delayed && '· Verzögert'}</p>
        <p>Soll {formatDate(task.start_date)} – {formatDate(task.end_date)}</p>
        {(task.actual_start || task.actual_end) && <p>Ist {task.actual_start ? formatDate(task.actual_start) : 'offen'} – {task.actual_end ? formatDate(task.actual_end) : 'offen'}</p>}
        {predecessors.length > 0 && <p>Vorgänger {predecessors.map((id) => taskTitles.get(id) ?? 'Weitere Aufgabe').join(', ')}</p>}
        {(task.section || task.trade) && <p>{[task.section, task.trade].filter(Boolean).join(' · ')}</p>}
      </li>
    })}</ol>
  </div>
}
