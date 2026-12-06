import Link from 'next/link'
import type { HelperWorkRow } from '@/lib/helper-fields'
import { formatMinutes } from '@/lib/helper-fields'
import { formatDate } from '@/lib/format'
import { RemoveWork, WorkForm } from './helper-forms'

function group(rows: HelperWorkRow[], key: (row: HelperWorkRow) => string, name: (row: HelperWorkRow) => string) {
  const values = new Map<string, { name: string; minutes: number }>()
  for (const row of rows) {
    const id = key(row)
    const previous = values.get(id)
    values.set(id, { name: name(row), minutes: (previous?.minutes ?? 0) + row.minutes })
  }
  return [...values.entries()].sort((a, b) => b[1].minutes - a[1].minutes)
}

export function WorkCharts({ rows }: { rows: HelperWorkRow[] }) {
  if (!rows.length) return null
  const total = rows.reduce((sum, row) => sum + row.minutes, 0)
  const groups = [
    { label: 'Je Person', data: group(rows, (row) => row.helper_id, (row) => row.helper_name) },
    { label: 'Je Bautag', data: group(rows, (row) => row.day_id, (row) => `${formatDate(row.day_date)} · ${row.day_title}`) },
    { label: 'Je Bauphase', data: group(rows, (row) => row.phase, (row) => row.phase || 'Ohne Bauphase') },
    { label: 'Je Gewerk', data: group(rows, (row) => row.trade, (row) => row.trade || 'Ohne Gewerk') },
    { label: 'Je Monat', data: group(rows, (row) => row.day_date.slice(0, 7), (row) => row.day_date.slice(0, 7).split('-').reverse().join('.')) },
  ]
  return <section className="section-stack">
    <h2>Stundenübersicht</h2>
    <p>{formatMinutes(total)} · {new Set(rows.map(({ helper_id }) => helper_id)).size} beteiligte Personen</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {groups.map(({ label, data }) => <details className="form-panel" key={label}>
        <summary className="cursor-pointer py-2 font-semibold">{label}</summary>
        <ul className="section-stack">
          {data.map(([id, item]) => <li key={id} className="break-words">
            <div className="flex flex-wrap justify-between gap-2"><span>{item.name}</span><span>{formatMinutes(item.minutes)}</span></div>
            <progress aria-label={`Anteil der Arbeitsstunden für ${item.name}`} max={total} value={item.minutes} />
          </li>)}
        </ul>
      </details>)}
    </div>
  </section>
}

export function WorkLog({ rows }: { rows: HelperWorkRow[] }) {
  if (!rows.length) return <p>Für diese Auswahl sind keine Arbeitszeiten erfasst.</p>
  return <div className="overflow-x-auto">
    <table className="w-full border-separate border-spacing-y-2 text-left">
      <caption className="sr-only">Arbeitszeiten nach Person und Bautag</caption>
      <thead><tr><th scope="col">Bautag</th><th scope="col">Person</th><th scope="col">Zeit</th><th scope="col">Tätigkeit</th><th scope="col">Verwaltung</th></tr></thead>
      <tbody>{rows.map((entry) => <tr key={entry.id}>
        <td className="pr-3 align-top"><Link href={`/admin/bautagebuch/${entry.day_id}`} className="text-link">{formatDate(entry.day_date)} · {entry.day_title}</Link></td>
        <td className="pr-3 align-top">{entry.helper_name}</td>
        <td className="pr-3 align-top whitespace-nowrap">{formatMinutes(entry.minutes)}</td>
        <td className="pr-3 align-top whitespace-pre-wrap break-words">{entry.activity || '—'}</td>
        <td className="pr-3 align-top">
          <details className="min-w-[7rem]">
            <summary className="cursor-pointer min-h-11">Bearbeiten</summary>
            <div className="section-stack min-w-[16rem]">
              <WorkForm entry={entry} helpers={[]} days={[]} />
              <RemoveWork id={entry.id} />
            </div>
          </details>
        </td>
      </tr>)}</tbody>
    </table>
  </div>
}
