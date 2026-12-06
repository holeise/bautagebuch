import { formatDate } from '@/lib/format'
import type { JournalCard, PublishedDay } from '@/lib/journal-fields'

export function JournalCards({ days }: { days: JournalCard[] }) {
  return <ol className="grid gap-3">
    {days.map((day) => <li key={day.day_id} className="panel section-stack p-4">
      <time dateTime={day.day_date} className="text-sm text-muted">{formatDate(day.day_date)}</time>
      <h2><a href={`/bautagebuch/${day.day_id}`} className="text-link">{day.title}</a></h2>
      {day.summary && <p className="whitespace-pre-wrap">{day.summary}</p>}
      <p className="text-sm text-muted">{[day.phase, day.trade].filter(Boolean).join(' · ')}</p>
    </li>)}
  </ol>
}

export function JournalContent({ day }: { day: PublishedDay }) {
  return <article className="form-panel section-stack break-words">
    <div className="page-heading">
      <p><time dateTime={day.day_date}>{formatDate(day.day_date)}</time></p>
      <h1>{day.title}</h1>
      {day.summary && <p className="whitespace-pre-wrap">{day.summary}</p>}
    </div>
    <dl className="grid gap-4 sm:grid-cols-3">
      {([['Bauphase', day.phase], ['Gewerk', day.trade], ['Wetter', day.weather]] as const).map(([label, value]) => value &&
        <div key={label}><dt className="font-semibold">{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {day.blocks.map(({ kind, text }, index) => {
      if (kind === 'heading') return <h2 className="whitespace-pre-wrap" key={index}>{text}</h2>
      if (kind === 'quote') return <blockquote className="border-l-4 border-current pl-4 whitespace-pre-wrap" key={index}>{text}</blockquote>
      return <p className="whitespace-pre-wrap" key={index}>{text}</p>
    })}
    {day.work_done && <section><h2>Ausgeführte Arbeiten</h2><p className="whitespace-pre-wrap">{day.work_done}</p></section>}
    {day.moments && <section><h2>Besondere Erlebnisse</h2><p className="whitespace-pre-wrap">{day.moments}</p></section>}
  </article>
}
