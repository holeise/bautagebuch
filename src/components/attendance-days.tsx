import Link from 'next/link'
import type { AttendanceDate } from '@/lib/helper-attendance'
import { formatHours } from '@/lib/helper-fields'
import { formatDate } from '@/lib/format'

export function AttendanceDays({ dates }: { dates?: Map<string, AttendanceDate> }) {
  if (!dates?.size) return <p>Noch keine Einsätze an veröffentlichten Bautagen.</p>
  return <ul className="grid gap-3">
    {[...dates].map(([date, { days, hours, missing }]) => <li key={date} className="panel p-3 break-words">
      <time dateTime={date} className="font-semibold">{formatDate(date)}</time>
      {days.length > 1 && <p>
        Tagessumme <strong>{formatHours(hours)}</strong>
        {hours !== null && missing > 0 && ` · ${missing} noch nicht erfasst`}
      </p>}
      {hours !== null && hours > 24 && <p className="notice">Über 24 Stunden an diesem Datum. Bitte prüfe die Bautage.</p>}
      <ul>{days.map((day) => <li key={day.day_id} className="flex flex-wrap items-baseline gap-x-3">
        <Link className="text-link min-h-11 py-2" href={`/admin/bautagebuch/${day.day_id}`}>{day.day_title}</Link>
        <span>{formatHours(day.hours)}</span>
      </li>)}</ul>
    </li>)}
  </ul>
}

export function HelperExportLinks({ helper }: { helper?: string }) {
  function href(format: string, historical = false) {
    const params = new URLSearchParams({ format })
    if (helper) params.set('helfer', helper)
    if (historical) params.set('historie', '1')
    return '/admin/helfer/export?' + params.toString()
  }
  return <section className="form-panel section-stack">
    <h2>Helfertage und Stunden exportieren</h2>
    <div className="flex flex-wrap gap-2">
      {['xlsx', 'csv', 'pdf'].map((format) => <a className="button button-secondary" href={href(format)} key={format}>{format.toUpperCase()} herunterladen</a>)}
    </div>
    <details>
      <summary>Historische Arbeitszeiten exportieren</summary>
      <div className="flex flex-wrap gap-2">
        {['xlsx', 'csv', 'pdf'].map((format) => <a className="button button-secondary" href={href(format, true)} key={format}>
          Stundenarchiv als {format.toUpperCase()}
        </a>)}
      </div>
    </details>
  </section>
}
