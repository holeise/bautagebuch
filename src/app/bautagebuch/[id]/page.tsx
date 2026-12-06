import { inlineMediaItems } from '@/lib/inline-media'
import { GuestMediaList } from '@/components/guest-media-list'
import { MediaGallery } from '@/components/media-gallery'
import { addGuestAnnotations, readMedia, readWebGuestMedia } from '@/lib/media'
import Link from 'next/link'
import { leaveVisitorSession } from '@/app/actions/contribution'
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
  const [{ data: photos, error: photosError }, { data: stories, error: storiesError }, { data: guestMedia, error: guestMediaError }] = await Promise.all([
    readMedia(access, { day: id, limit: 100 }),
    access.kind === 'visitor'
      ? access.client.rpc('read_visitor_contributions', { p_secret: access.secret, p_day_id: id })
      : access.kind === 'public' ? { data: [], error: null }
        : access.client.from('visitor_contributions').select('id, message').eq('project_id', access.projectId)
        .eq('status', 'approved').eq('day_id', id).order('created_at', { ascending: false }).limit(100),
    access.kind === 'visitor'
      ? access.client.rpc('read_visitor_guest_media', { p_secret: access.secret, p_day_id: id, p_asset: null })
      : access.kind === 'public' ? readWebGuestMedia(access, id)
        : access.client.from('approved_guest_media').select('id, preview_mime').eq('project_id', access.projectId).eq('day_id', id).limit(100),
  ])
  const markedGuestMedia = access.kind === 'visitor' ? await addGuestAnnotations(access, guestMedia) : guestMedia
  const cover = photos?.find((item) => item.is_cover)
  return <div className="page-stack">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Require fresh visitor authorization. */}
    <a className="text-link" href="/bautagebuch">Zum Bautagebuch</a>
    {cover && <figure className="panel overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- Enforce authorization in the image request. */}
      <img className="max-h-96 w-full object-cover" src={`/api/medien/${cover.id}`} alt={cover.caption} />
    </figure>}
    <JournalContent day={data} media={inlineMediaItems(photos ?? [], markedGuestMedia ?? [])} />
    {photosError && <p className="notice notice-error" role="alert">Die Fotos konnten nicht geladen werden.</p>}
    {Boolean(photos?.length) && <section className="section-stack"><h2>Fotos zu diesem Bautag</h2><MediaGallery media={photos ?? []} /></section>}
    {(storiesError || guestMediaError) && <p className="notice notice-error" role="alert">Die Beiträge konnten nicht geladen werden.</p>}
    {Boolean(stories?.some((story) => story.message) || guestMedia?.length) && <section className="section-stack">
      <h2>Erlebnisse zu diesem Bautag</h2>
      <ul className="section-stack">{stories?.filter((story) => story.message).map((story) => <li className="panel p-4 whitespace-pre-wrap break-words" key={story.id}>{story.message}</li>)}</ul>
      {Boolean(guestMedia?.length) && <GuestMediaList media={markedGuestMedia ?? []} />}
    </section>}
    {access.kind === 'visitor' && <div className="flex flex-wrap gap-4">
      <Link href={`/beitragen?bautag=${id}`} prefetch={false} className="button">Fotos &amp; Erlebnisse beitragen</Link>
      <form action={leaveVisitorSession}><button className="button button-secondary" type="submit">Besuch beenden</button></form>
    </div>}
  </div>
}
