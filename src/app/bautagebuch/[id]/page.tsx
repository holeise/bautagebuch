import { MediaGallery } from '@/components/media-gallery'
import { readMedia } from '@/lib/media'
import { notFound } from 'next/navigation'
import { AccessRequired } from '@/components/access-required'
import { JournalContent } from '@/components/journal-content'
import { getJournalAccess, isUuid, readDay } from '@/lib/journal'

export default async function JournalDayPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getJournalAccess()
  if (!access) return <AccessRequired />
  const { id } = await params
  if (!isUuid(id)) notFound()
  const { data, error } = await readDay(access, id)
  if (error) return <p className="notice notice-error" role="alert">Der Bautag konnte nicht geladen werden.</p>
  if (!data) notFound()
  const { data: photos, error: photosError } = await readMedia(access, { day: id, limit: 100 })
  const cover = photos?.find((item) => item.is_cover)
  return <div className="page-stack">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Require fresh visitor authorization. */}
    <a className="text-link" href="/bautagebuch">Zum Bautagebuch</a>
    {cover && <figure className="panel overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- Enforce authorization in the image request. */}
      <img className="max-h-96 w-full object-cover" src={`/api/medien/${cover.id}`} alt={cover.caption} />
    </figure>}
    <JournalContent day={data} />
    {photosError && <p className="notice notice-error" role="alert">Die Fotos konnten nicht geladen werden.</p>}
    {Boolean(photos?.length) && <section className="section-stack"><h2>Fotos zu diesem Bautag</h2><MediaGallery media={photos ?? []} /></section>}
  </div>
}
