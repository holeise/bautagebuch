import { House } from 'lucide-react'
import type { CasaCard } from '@/lib/casa-media'
import { MarkedPhoto } from './marked-photo'
import { GuestMediaContent } from './guest-media-list'
import { isMediaBlock, type InlineMedia } from '@/lib/journal-fields'
import { formatDate } from '@/lib/format'
import type { JournalCard, PublishedDay } from '@/lib/journal-fields'

export function JournalCards({ days, details = [] }: { days: JournalCard[]; details?: CasaCard[] }) {
  const byDay = new Map(details.map((item) => [item.day_id, item]))
  return <ol className="journal-cards">
    {days.map((day) => {
      const info = byDay.get(day.day_id)
      const excerpt = (info?.excerpt || day.summary || '').trim()
      return <li key={day.day_id} className="panel journal-card">
        <a href={`/bautagebuch/${day.day_id}`} className="journal-card-link">
          <div className="journal-card-image">
            {info?.cover_id ?
              // eslint-disable-next-line @next/next/no-img-element -- Require an authorized same-origin derivative.
              <img src={`/api/${info.cover_source === 'guest' ? 'gastmedien' : 'medien'}/${info.cover_id}?format=klein`}
                alt="" loading="lazy" decoding="async" /> : <House size={36} strokeWidth={1} aria-hidden />}
          </div>
          <div className="journal-card-copy">
            <time dateTime={day.day_date} className="text-sm text-muted">{formatDate(day.day_date)}</time>
            <h2>{day.title}</h2>
            {excerpt && <p className="line-clamp-3">{excerpt}</p>}
            {info && <p className="text-sm text-muted">{info.photo_count} {info.photo_count === 1 ? 'Foto' : 'Fotos'}
              {' · '}{info.contribution_count} {info.contribution_count === 1 ? 'Beitrag' : 'Beiträge'}</p>}
          </div>
        </a>
      </li>
    })}
  </ol>
}

export function JournalContent({ day, media = [] }: { day: PublishedDay; media?: InlineMedia[] }) {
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
    {day.blocks.map(({ kind, text, mediaIds }, index) => {
      if (isMediaBlock(kind)) {
        const items = (mediaIds ?? []).map((id) => media.find((asset) => asset.id === id))
          .filter((item): item is InlineMedia => Boolean(item))
        if (!items.length) return null
        return <figure className="section-stack" key={index}>
          <div className={kind === 'gallery' ? 'grid gap-3 sm:grid-cols-2' : undefined}>
            {items.map((item, position) => item.kind === 'photo' ?
              <a href={`/api/medien/${item.id}`} aria-label={`Foto öffnen: ${item.caption}`} key={position}>
                <MarkedPhoto id={item.id} alt={item.caption} marks={item.annotations} />
              </a> : item.kind === 'video' ? <video key={position} src={`/api/medien/${item.id}`} controls playsInline preload="none"
                aria-label={item.caption} className="w-full max-h-[34rem] rounded-lg" /> : <GuestMediaContent key={position} item={{ id: item.id, annotations: item.annotations, preview_mime: item.kind === 'guest-video' ? 'video/mp4' : 'image/webp' }} caption={item.caption} />)}
          </div>
          {text && <figcaption className="whitespace-pre-wrap">{text}</figcaption>}
        </figure>
      }
      if (kind === 'heading') return <h2 className="whitespace-pre-wrap" key={index}>{text}</h2>
      if (kind === 'quote') return <blockquote className="border-l-4 border-current pl-4 whitespace-pre-wrap" key={index}>{text}</blockquote>
      return <p className="whitespace-pre-wrap" key={index}>{text}</p>
    })}
    {day.work_done && <section><h2>Ausgeführte Arbeiten</h2><p className="whitespace-pre-wrap">{day.work_done}</p></section>}
    {day.moments && <section><h2>Besondere Erlebnisse</h2><p className="whitespace-pre-wrap">{day.moments}</p></section>}
  </article>
}
