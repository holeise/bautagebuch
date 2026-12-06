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

export default async function Schedule({ searchParams }: { searchParams: Promise<{ ansicht?: string; monat?: string; besprechung?: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const params = await searchParams
  const mode = params.ansicht === 'kalender' || params.ansicht === 'zeitstrahl' ? params.ansicht : 'liste'
  const today = berlinDate.format(new Date())
  const month = typeof params.monat === 'string' && isJournalDate(params.monat + '-01') ? params.monat : today.slice(0, 7)
  const meeting = typeof params.besprechung === 'string' && isUuid(params.besprechung) ? params.besprechung : ''
  const first = new Date(month + '-01T00:00:00Z')
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0))
  const length = last.getUTCDate()
  const isoEnd = last.toISOString().slice(0, 10)
  let query = client.from('project_tasks').select('*').eq('project_id', projectId)
  if (meeting) query = query.eq('meeting_id', meeting)
  if (mode !== 'liste') query = query.lte('start_date', isoEnd).gte('end_date', month + '-01')
  const [result, choices] = await Promise.all([
    query.order('start_date').order('title').order('id').limit(300),
    taskChoices(access),
  ])
  const tasks = result.data ?? []
  const startsAt = (date: string) => Math.round((Date.parse(date) - first.getTime()) / milliseconds)
  const active = new Set(tasks.map((task) => task.id))

  return <div className="page-stack">
    <h1>Bauzeitenplan</h1>
    <details className="form-panel" open={Boolean(meeting)}>
      <summary className="cursor-pointer min-h-11 font-semibold">Neue Aufgabe oder Meilenstein</summary>
      <TaskForm {...choices} meeting={meeting || undefined} />
    </details>
    {(result.error || choices.error) && <p className="notice notice-error" role="alert">Ein Teil des Bauzeitenplans konnte nicht geladen werden.</p>}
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
      <button className="button button-secondary" type="submit">Ansicht aktualisieren</button>
    </form>
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Direct XLSX response. */}
    <a className="button button-secondary" href="/admin/bauzeitenplan/export">Bauzeitenplan als XLSX</a>
    {tasks.length === 0 && !result.error && <p>Für diese Ansicht sind keine Aufgaben vorhanden.</p>}
    {mode === 'kalender' && <section className="form-panel section-stack">
      <h2>{new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first)}</h2>
      <div className="grid grid-cols-7 gap-1">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((day) => <span className="text-center font-semibold" key={day}>{day}</span>)}
        {Array.from({ length: (first.getUTCDay() + 6) % 7 }, (_, index) => <span key={index} aria-hidden />)}
        {Array.from({ length }, (_, index) => {
          const date = month + '-' + String(index + 1).padStart(2, '0')
          const scheduled = tasks.filter((task) => task.start_date <= date && task.end_date >= date)
          return <div key={date} className="panel min-h-14 p-1 text-center">
            <time dateTime={date}>{index + 1}</time>
            {scheduled.length > 0 && <p className="text-xs" aria-label={`${scheduled.length} laufende Aufgaben`}>{scheduled.length}</p>}
          </div>
        })}
      </div>
    </section>}
    {mode === 'zeitstrahl' && tasks.length > 0 && <ul className="form-panel section-stack">
      {tasks.map((task) => {
        const begin = Math.max(0, startsAt(task.start_date))
        const duration = Math.min(length, startsAt(task.end_date) + 1) - begin
        return <li key={task.id}>
          <Link className="text-link" href={`/admin/bauzeitenplan/${task.id}`}>{task.title}</Link>
          <div className="relative my-2 h-6 rounded bg-[var(--color-line)]" aria-hidden="true">
            <div className="absolute h-full rounded bg-[#874730]" style={{ left: `${100 * begin / length}%`, width: `${100 * duration / length}%` }} />
          </div>
          <p>{formatDate(task.start_date)} – {formatDate(task.end_date)}</p>
        </li>
      })}
    </ul>}
    <ol className="section-stack">{tasks.map((task) => {
      const delayed = task.actual_end ? task.actual_end > task.end_date : task.state !== 'done' && task.end_date < today
      const predecessor = task.predecessor_id ? tasks.find((item) => item.id === task.predecessor_id) : undefined
      return <li className="form-panel section-stack" key={task.id}>
        <h2><Link className="text-link" href={`/admin/bauzeitenplan/${task.id}`}>{task.title}</Link></h2>
        <p>{taskStates[task.state]} · {task.progress} % {task.milestone && '· Meilenstein'} {delayed && '· Verzögert'}</p>
        <p>Soll {formatDate(task.start_date)} – {formatDate(task.end_date)}</p>
        {(task.actual_start || task.actual_end) && <p>Ist {task.actual_start ? formatDate(task.actual_start) : 'offen'} – {task.actual_end ? formatDate(task.actual_end) : 'offen'}</p>}
        {predecessor && active.has(predecessor.id) && <p>Vorgänger {predecessor.title}{predecessor.state !== 'done' && ' · Noch offen'}</p>}
        {(task.section || task.trade) && <p>{[task.section, task.trade].filter(Boolean).join(' · ')}</p>}
      </li>
    })}</ol>
  </div>
}
