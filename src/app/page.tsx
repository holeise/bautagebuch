import { formatMinutes } from '@/lib/helper-fields'
import {
  ArrowRight, BookOpen, Flag, Hammer, House,
} from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { formatDate } from '@/lib/format'
import { getReadingAccess, getVisitor, readDashboard } from '@/lib/visitor'
import { countDays, readDays } from '@/lib/journal'
import { readMedia, countMedia, countGuestGallery } from '@/lib/media'
import { MediaGallery } from '@/components/media-gallery'
import { JournalCards } from '@/components/journal-content'
import { AccessRequired } from '@/components/access-required'
import Link from 'next/link'
import { leaveVisitorSession } from './actions/contribution'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function Dashboard() {
  const access = await getReadingAccess()
  if (!access) {
    const visitor = await getVisitor()
    if (visitor?.scope === 'upload') redirect('/beitragen')
    if (visitor?.scope === 'day') redirect('/bautagebuch')
    return <AccessRequired />
  }
  if (access.kind === 'public' && !access.visibility.show_home) return <AccessRequired />
  const [{ data: project, error }, { data: days, error: daysError }, dayCount, { data: photos }, mediaCount, guestCount, { data: helperTotals }] = await Promise.all([
    readDashboard(access), readDays(access, { limit: 3 }), countDays(access), readMedia(access, { limit: 6 }), countMedia(access), countGuestGallery(access),
    access.kind === 'visitor' ? access.client.rpc('visitor_helper_totals', { p_secret: access.secret }).maybeSingle() : { data: null },
  ])
  const hero = photos?.find((photo) => photo.is_cover) ?? photos?.find((photo) => photo.preview_mime !== 'video/mp4')
  const progress = project?.progress ?? null

  return (
    <div className="dashboard">
      <section className="hero" aria-labelledby="dashboard-title">
        <div className="hero-copy">
          <p className="hero-subtitle">Unser Zuhause. Unsere Geschichte.</p>
          <h1 id="dashboard-title">{project?.name ?? 'Unser Hausbau'}</h1>
          <p className="hero-description">
            {project?.description || 'Hier sammeln wir die Etappen unseres Hausbaus. Begleite uns vom ersten Bauschritt bis zum Einzug.'}
          </p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Recheck visitor authorization. */}
          <a href="/bautagebuch" className="button">Zum Bautagebuch <ArrowRight size={17} aria-hidden /></a>
          {access.kind === 'visitor' && <Link href="/beitragen" prefetch={false} className="button button-secondary">Fotos &amp; Erlebnisse beitragen</Link>}
        </div>
        {hero ? <figure className="hero-art overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element -- Enforce authorization in the image request. */}
          <img className="absolute inset-0 h-full w-full object-cover" src={`/api/medien/${hero.id}`} alt={hero.caption} />
        </figure> : <div className="hero-art" role="img" aria-label="Platzhalter für das Titelbild des Bauprojekts">
          <div className="art-arch" aria-hidden="true"><House size={82} strokeWidth={0.75} /></div>
          <span aria-hidden="true">Titelbild folgt</span>
        </div>}
      </section>

      {error && <p className="notice notice-error" role="alert">Die Projektdaten können gerade nicht geladen werden.</p>}

      <section aria-labelledby="project-status">
        <h2 id="project-status">Projektstand</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="panel phase-panel">
            <span className="tile-icon"><Hammer size={21} strokeWidth={1.7} aria-hidden /></span>
            <div>
              <h3>Aktuelle Bauphase</h3>
              <p className={project?.phase ? 'phase-value' : 'mt-1 text-muted'}>
                {project?.phase || 'Noch keine Bauphase veröffentlicht'}
              </p>
            </div>
          </div>
          <div className="panel progress-panel">
            <div className="flex items-start justify-between gap-3">
              <h3 id="progress-label">Baufortschritt</h3>
              {progress !== null && <span className="progress-value">{progress} %</span>}
            </div>
            {progress !== null
              ? <progress aria-labelledby="progress-label" value={progress} max={100} />
              : <div className="progress-track" aria-hidden="true" />}
            <p className="text-sm text-muted">{progress === null ? 'Noch nicht festgelegt' : 'Manuell gepflegt'}</p>
          </div>
        </div>
      </section>

      {helperTotals && <section className="panel section-stack p-4">
        <h2>Gemeinsam gebaut</h2>
        <p>{helperTotals.helper_count} beteiligte Personen · {formatMinutes(helperTotals.minutes)}</p>
      </section>}

      {mediaCount !== null && guestCount !== null && <p className="panel p-4">{mediaCount + guestCount} freigegebene Fotos und Videos</p>}
      {photos && photos.length > 0 && <section className="section-stack">
        <h2>Neueste Projektmedien</h2>
        <MediaGallery media={photos} />
      </section>}

      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="recent">
          <div className="section-heading">
            <h2 id="recent">Letzte Bautage</h2>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Recheck visitor authorization. */}
            <a href="/bautagebuch" className="text-link">Alle Bautage <ArrowRight size={15} aria-hidden /></a>
          </div>
          {dayCount !== null && <p className="mb-3 text-muted">{dayCount} veröffentlichte Bautage</p>}
          {daysError ? <p className="notice notice-error" role="alert">Die letzten Bautage konnten nicht geladen werden.</p>
            : days?.length ? <JournalCards days={days} /> : <EmptyState icon={BookOpen} title="Es sind noch keine Bautage veröffentlicht." />}
        </section>
        <section aria-labelledby="milestones">
          <h2 id="milestones" className="mb-4">Meilensteine</h2>
          {project && "milestones" in project && project.milestones.length ? (
            <ul className="panel milestone-list">
              {project.milestones.map((milestone, index) => (
                <li key={index}>
                  <Flag size={17} aria-hidden />
                  <span>{milestone.title}</span>
                  {milestone.date && <time dateTime={milestone.date}>{formatDate(milestone.date)}</time>}
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={Flag} title="Noch keine Meilensteine veröffentlicht" />}
        </section>
      </div>
      {access.kind === 'visitor' && <form action={leaveVisitorSession}>
        <button className="button button-secondary" type="submit">Besuch beenden</button>
      </form>}
    </div>
  )
}
