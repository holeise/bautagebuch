import { Images } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { GuestMediaList } from '@/components/guest-media-list'
import { MediaGallery } from '@/components/media-gallery'
import { readGuestGallery, readMedia } from '@/lib/media'
import type { JournalAccess } from '@/lib/journal'

export async function LegacyGallery({ access, seite, quelle }: { access: JournalAccess; seite?: string; quelle?: string }) {
  const page = typeof seite === 'string' && /^\d{1,5}$/.test(seite) ? Math.max(1, Number(seite)) : 1
  const guests = quelle === 'beitraege'
  const result = guests ? await readGuestGallery(access, (page - 1) * 24, 25) : null
  const photos = !guests ? await readMedia(access, { offset: (page - 1) * 24, limit: 25 }) : null
  const data = result?.data ?? photos?.data
  function pageLink(value: number) { return `?quelle=${guests ? 'beitraege' : 'fotos'}&seite=${value}` }
  return <div className="page-stack">
    <div className="page-heading"><h1>Galerie</h1></div>
    <div className="flex flex-wrap gap-3">
      <a className="button button-secondary" aria-current={!guests ? 'page' : undefined} href="?quelle=fotos">Projektfotos</a>
      <a className="button button-secondary" aria-current={guests ? 'page' : undefined} href="?quelle=beitraege">Fotos und Videos aus Beiträgen</a>
    </div>
    {(photos?.error || result?.error) && <p className="notice notice-error" role="alert">Die Galerie konnte nicht geladen werden.</p>}
    {data?.length === 0 && <EmptyState icon={Images} title="Noch keine Medien in dieser Ansicht" />}
    {guests ? <GuestMediaList media={result?.data?.slice(0, 24) ?? []} /> : <MediaGallery media={photos?.data?.slice(0, 24) ?? []} />}
    <div className="flex flex-wrap gap-4">
      {page > 1 && <a className="button button-secondary" href={pageLink(page - 1)}>Vorherige Seite</a>}
      {data && data.length > 24 && <a className="button button-secondary" href={pageLink(page + 1)}>Nächste Seite</a>}
    </div>
  </div>
}
