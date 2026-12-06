import Link from 'next/link'
import type { HelperAttendanceRow } from '@/lib/helper-fields'
import { formatDate } from '@/lib/format'

export function AttendanceDays({ dates }: { dates?: Map<string, HelperAttendanceRow[]> }) {
  if (!dates?.size) return <p>Noch keine Einsätze an veröffentlichten Bautagen.</p>
  return <ul className="grid gap-3">
    {[...dates].map(([date, days]) => <li key={date} className="panel p-3 break-words">
      <time dateTime={date} className="font-semibold">{formatDate(date)}</time>
      <ul>{days.map((day) => <li key={day.day_id}>
        <Link className="text-link" href={`/admin/bautagebuch/${day.day_id}`}>{day.day_title}</Link>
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
    <h2>Helfertage exportieren</h2>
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
