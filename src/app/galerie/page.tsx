import type { Metadata } from 'next'
import { Images } from 'lucide-react'
import { AccessRequired } from '@/components/access-required'
import { EmptyState } from '@/components/empty-state'
import { MediaGallery } from '@/components/media-gallery'
import { readMedia } from '@/lib/media'
import { getReadingAccess } from '@/lib/visitor'

export const metadata: Metadata = { title: 'Galerie' }

export default async function Gallery({ searchParams }: { searchParams: Promise<{ seite?: string }> }) {
  const access = await getReadingAccess()
  if (!access) return <AccessRequired />
  const { seite } = await searchParams
  const page = typeof seite === 'string' && /^\d{1,5}$/.test(seite) ? Math.max(1, Number(seite)) : 1
  const { data, error } = await readMedia(access, { offset: (page - 1) * 24, limit: 25 })
  return <div className="page-stack">
    <div className="page-heading"><h1>Galerie</h1></div>
    {error && <p className="notice notice-error" role="alert">Die Galerie konnte nicht geladen werden.</p>}
    {data?.length === 0 && <EmptyState icon={Images} title="Noch keine Fotos in dieser Ansicht" />}
    <MediaGallery media={data?.slice(0, 24) ?? []} />
    <div className="flex flex-wrap gap-4">
      {page > 1 && <a className="button button-secondary" href={`?seite=${page - 1}`}>Vorherige Seite</a>}
      {data && data.length > 24 && <a className="button button-secondary" href={`?seite=${page + 1}`}>Nächste Seite</a>}
    </div>
  </div>
}
