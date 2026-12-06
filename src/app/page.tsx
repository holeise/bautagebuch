import { ArrowRight, BookOpen, House } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { EmptyState } from '@/components/empty-state'
import { JournalCards } from '@/components/journal-content'
import { readCasaCards } from '@/lib/casa-media'
import { readDays } from '@/lib/journal'
import { readMedia } from '@/lib/media'
import { getReadingAccess, getVisitor } from '@/lib/visitor'
import { leaveVisitorSession } from './actions/contribution'

export const dynamic = 'force-dynamic'

export default async function Dashboard() {
  const access = await getReadingAccess()
  if (!access) {
    const visitor = await getVisitor()
    if (visitor?.scope === 'upload') redirect('/beitragen')
    if (visitor?.scope === 'day') redirect('/bautagebuch')
  }
  const visible = access && (access.kind !== 'public' || access.visibility.show_home) ? access : null
  const [journal, photos] = visible ? await Promise.all([readDays(visible, { limit: 6 }), readMedia(visible, { limit: 12 })]) : [null, null]
  const days = journal?.data ?? []
  const cards = visible ? await readCasaCards(visible, days) : []
  const hero = photos?.data?.find((photo) => photo.preview_mime === 'image/webp' && photo.is_cover) ??
    photos?.data?.find((photo) => photo.preview_mime === 'image/webp')
  const fallback = days.map((day) => cards.find((card) => card.day_id === day.day_id)).find((card) => card?.cover_id)
  const heroUrl = hero ? `/api/medien/${hero.id}` : fallback
    ? `/api/${fallback.cover_source === 'guest' ? 'gastmedien' : 'medien'}/${fallback.cover_id}` : null

  return <div className="page-stack">
    <section className={heroUrl ? 'hero casa-hero' : 'hero casa-hero casa-hero-no-image'} aria-labelledby="dashboard-title">
      <div className="hero-copy">
        <p className="hero-subtitle">Unser Zuhause. Unsere Geschichte.</p>
        <h1 id="dashboard-title">Casa del Holei</h1>
        {visible ? <div className="hero-actions">
          <Link href="/bautagebuch" className="button" prefetch={false}>Bautagebuch <ArrowRight size={17} aria-hidden /></Link>
          {visible.kind === 'visitor' && <Link href="/beitragen" prefetch={false} className="button button-secondary">Beitrag hinzufügen</Link>}
          {(visible.kind !== 'public' || visible.visibility.show_gallery) && <Link href="/galerie" className="text-link" prefetch={false}>Zur Galerie</Link>}
          {visible.kind === 'admin' && <Link href="/admin" className="text-link" prefetch={false}>Verwaltung</Link>}
        </div> : <p>Dieses Bautagebuch ist privat. Öffne den Besucherlink oder scanne den QR-Code, den du erhalten hast.</p>}
      </div>
      {heroUrl ? <figure className="hero-art overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element -- Same-origin preview with server-side authorization. */}
        <img className="absolute inset-0 h-full w-full object-cover" src={heroUrl} alt={hero?.caption ?? ''} fetchPriority="high" />
      </figure> : <div className="hero-art" aria-hidden="true">
        <div className="art-arch"><House size={76} strokeWidth={0.75} /></div>
      </div>}
    </section>
    {visible && <section className="section-stack" aria-labelledby="recent">
      <h2 id="recent">Neueste Bautage</h2>
      {journal?.error ? <p className="notice notice-error" role="alert">Die Bautage konnten nicht geladen werden.</p>
        : days.length ? <JournalCards days={days} details={cards} /> : <EmptyState icon={BookOpen} title="Es sind noch keine Bautage veröffentlicht." />}
    </section>}
    {visible?.kind === 'visitor' && <form action={leaveVisitorSession}>
      <button className="button button-secondary" type="submit">Besuch beenden</button>
    </form>}
  </div>
}
