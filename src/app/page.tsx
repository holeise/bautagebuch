import Link from 'next/link'
import {
  ArrowRight, BookOpen, Flag, Hammer, House, Images, Timer, UsersRound,
} from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { formatDate } from '@/lib/format'
import { getPublicProject } from '@/lib/project'

// Use a live anonymous projection on each request, even if Supabase was absent at build time.
export const dynamic = 'force-dynamic'

const metrics = [
  { label: 'Veröffentlichte Bautage', icon: BookOpen },
  { label: 'Freigegebene Medien', icon: Images },
  { label: 'Freigegebene Helferstunden', icon: Timer },
  { label: 'Freigegebene Helferanzahl', icon: UsersRound },
]

export default async function Dashboard() {
  const result = await getPublicProject()
  const project = result.status === 'published' ? result.project : null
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
          <Link href="/bautagebuch" className="button">Zum Bautagebuch <ArrowRight size={17} aria-hidden /></Link>
        </div>
        <div className="hero-art" role="img" aria-label="Platzhalter für das Titelbild des Bauprojekts">
          <div className="art-arch" aria-hidden="true"><House size={82} strokeWidth={0.75} /></div>
          <span aria-hidden="true">Titelbild folgt</span>
        </div>
      </section>

      {result.status === 'unconfigured' && (
        <p className="notice">Die App ist noch nicht mit Supabase verbunden. Projektdaten erscheinen nach der Einrichtung und Freigabe.</p>
      )}
      {result.status === 'empty' && (
        <p className="notice">Für dieses Projekt sind noch keine Angaben zur öffentlichen Anzeige freigegeben.</p>
      )}
      {result.status === 'error' && (
        <p className="notice notice-error" role="alert">Die Projektdaten können gerade nicht geladen werden. Bitte versuche es später erneut.</p>
      )}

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

      <section aria-labelledby="stats">
        <h2 id="stats">Das Projekt in Zahlen</h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {metrics.map(({ label, icon: Icon }) => (
            <div key={label} className="panel metric">
              <Icon size={20} strokeWidth={1.6} aria-hidden />
              <dt>{label}</dt>
              <dd><span aria-hidden="true">—</span><span className="sr-only">Keine Daten veröffentlicht</span></dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="recent">
          <div className="section-heading">
            <h2 id="recent">Letzte Bautage</h2>
            <Link href="/bautagebuch" className="text-link">Alle Bautage <ArrowRight size={15} aria-hidden /></Link>
          </div>
          <EmptyState icon={BookOpen} title="Hier beginnt das Bautagebuch.">
            Es sind noch keine Bautage veröffentlicht.
          </EmptyState>
        </section>
        <section aria-labelledby="milestones">
          <h2 id="milestones" className="mb-4">Meilensteine</h2>
          {project?.milestones.length ? (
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
    </div>
  )
}
