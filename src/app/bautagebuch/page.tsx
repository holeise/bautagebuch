import type { Metadata } from 'next'
import { BookOpen } from 'lucide-react'
import { AccessRequired } from '@/components/access-required'
import { EmptyState } from '@/components/empty-state'
import { JournalCards } from '@/components/journal-content'
import { getJournalAccess, readDays } from '@/lib/journal'
import { readCasaCards } from '@/lib/casa-media'
import { isJournalDate } from '@/lib/journal-fields'

export const metadata: Metadata = { title: 'Bautagebuch' }

type Filter = Record<string, string | string[] | undefined>

function field(query: Filter, key: string, limit: number) {
  const value = query[key]
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

const berlinMonth = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' })
const monthTitle = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', year: 'numeric', month: 'long' })
const weekdays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

function getCalendar(month: string) {
  const from = month + '-01'
  const first = new Date(from)
  const to = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)
  const offset = (first.getUTCDay() + 6) % 7
  return { from, to, title: monthTitle.format(first), offset, length: Number(to.slice(8)) }
}

export default async function Journal({ searchParams }: { searchParams: Promise<Filter> }) {
  const access = await getJournalAccess()
  if (!access) return <AccessRequired />

  const params = await searchParams
  const restricted = access.kind === 'visitor' && access.scope === 'day'
  const mode = !restricted && field(params, 'ansicht', 20) === 'kalender' ? 'kalender' : 'timeline'
  const monthInput = field(params, 'monat', 7)
  const month = isJournalDate(monthInput + '-01') ? monthInput : berlinMonth.format(new Date())
  const calendar = mode === 'kalender' ? getCalendar(month) : null
  const start = field(params, 'von', 10)
  const end = field(params, 'bis', 10)
  const search = field(params, 'suche', 160)
  const phase = field(params, 'phase', 100)
  const trade = field(params, 'gewerk', 100)
  const requestedPage = field(params, 'seite', 5)
  const page = !restricted && /^\d{1,5}$/.test(requestedPage) ? Math.max(1, Number(requestedPage)) : 1
  const limit = calendar ? 90 : 30
  const { data, error } = await readDays(access, restricted ? { limit: 1 } : {
    after: calendar?.from ?? (isJournalDate(start) ? start : null),
    before: calendar?.to ?? (isJournalDate(end) ? end : null),
    offset: (page - 1) * limit, limit: limit + 1, search: search || null, phase: phase || null, trade: trade || null,
  })
  const results = data?.slice(0, limit) ?? []
  const cards = await readCasaCards(access, results)
  const activeDates = new Set(results.map((day) => day.day_date))
  const query = new URLSearchParams({ ansicht: mode, monat: month, von: start, bis: end, suche: search, phase, gewerk: trade })
  function pageLink(value: number) {
    const copy = new URLSearchParams(query)
    copy.set('seite', String(value))
    return '?' + copy.toString()
  }

  return <div className="page-stack">
    <div className="page-heading"><h1>Bautagebuch</h1></div>
    {!restricted && <form method="get" className="form-panel section-stack">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="field">Titel suchen<input name="suche" defaultValue={search} maxLength={160} /></label>
        <label className="field">Bauphase<input name="phase" defaultValue={phase} maxLength={100} /></label>
        <label className="field">Gewerk<input name="gewerk" defaultValue={trade} maxLength={100} /></label>
        <label className="field">Ansicht<select name="ansicht" defaultValue={mode}>
          <option value="timeline">Chronologisch</option><option value="kalender">Kalender</option>
        </select></label>
        {mode === 'kalender'
          ? <label className="field">Monat<input name="monat" type="month" defaultValue={month} /></label>
          : <>
            <label className="field">Von<input name="von" type="date" defaultValue={start} /></label>
            <label className="field">Bis<input name="bis" type="date" defaultValue={end} /></label>
          </>}
      </div>
      <button className="button" type="submit">Ansicht aktualisieren</button>
    </form>}
    {error && <p className="notice notice-error" role="alert">Das Bautagebuch konnte nicht geladen werden.</p>}
    {calendar && <section className="form-panel section-stack" aria-labelledby="calendar-title">
      <div className="flex flex-wrap gap-2">
        {[-1, 1].map((shift) => {
          const first = new Date(calendar.from)
          const next = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + shift, 1)).toISOString().slice(0, 7)
          const target = new URLSearchParams(query)
          target.set('monat', next)
          return isJournalDate(next + '-01') && <a className="button button-secondary" href={`?${target}`} key={shift}>
            {shift < 0 ? 'Vorheriger Monat' : 'Nächster Monat'}
          </a>
        })}
      </div>
      <h2 id="calendar-title">{calendar.title}</h2>
      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdays.map((day) => <span className="text-sm font-bold" key={day}>{day}</span>)}
        {Array.from({ length: calendar.offset }, (_, index) => <span key={index} aria-hidden />)}
        {Array.from({ length: calendar.length }, (_, index) => {
          const date = month + '-' + String(index + 1).padStart(2, '0')
          const match = activeDates.has(date)
          const target = new URLSearchParams({ ansicht: 'timeline', von: date, bis: date, suche: search, phase, gewerk: trade })
          return match
            ? <a href={`?${target}`} className="button justify-center px-0" key={date} aria-label={`Bautage am ${index + 1}. ${calendar.title}`}>{index + 1}</a>
            : <span className="grid min-h-11 place-items-center" key={date}>{index + 1}</span>
        })}
      </div>
    </section>}
    {!error && results.length === 0 && <EmptyState icon={BookOpen} title="Keine Bautage in dieser Ansicht" />}
    <JournalCards days={results} details={cards} />
    <div className="flex flex-wrap gap-4">
      {page > 1 && <a className="button button-secondary" href={pageLink(page - 1)}>Vorherige Seite</a>}
      {data && data.length > limit && <a className="button button-secondary" href={pageLink(page + 1)}>Nächste Seite</a>}
    </div>
  </div>
}
