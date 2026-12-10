import { parseAnnotations } from '@/lib/photo-annotations'
import { readDayHelperChoices } from '@/lib/helper-attendance'
import { formatDate } from '@/lib/format'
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
  const [{ data: photos, error: photosError }, { data: stories, error: storiesError }, { data: guestMedia, error: guestMediaError }, { data: helpers }] = await Promise.all([
    readMedia(access, { day: id, limit: 100 }),
    access.kind === 'visitor'
      ? access.client.rpc('read_day_contributions', { p_secret: access.secret, p_day: id }).then(async (result) => {
        if (result.error?.code !== 'PGRST202') return result
        const legacy = await access.client.rpc('read_visitor_contributions', { p_secret: access.secret, p_day_id: id })
        return { ...legacy, data: legacy.data?.map((row) => ({ ...row, author_name: null, contribution_date: null, assets: [] })) }
      })
      : access.kind === 'public' ? { data: [], error: null }
        : access.client.from('visitor_contributions').select('id, message, author_name, contribution_date').eq('project_id', access.projectId)
        .eq('status', 'approved').eq('day_id', id).order('created_at', { ascending: false }).limit(100)
        .then((result) => ({ ...result, data: result.data?.map((row) => ({ ...row, assets: [] })) })),
    access.kind === 'visitor'
      ? access.client.rpc('read_visitor_guest_media', { p_secret: access.secret, p_day_id: id, p_asset: null })
      : access.kind === 'public' ? readWebGuestMedia(access, id)
        : access.client.from('approved_guest_media').select('id, preview_mime').eq('project_id', access.projectId).eq('day_id', id).limit(100),
    access.kind === 'visitor' ? access.client.rpc('read_visitor_day_helpers', { p_secret: access.secret, p_day: id })
      : access.kind === 'public' ? { data: null } : readDayHelperChoices(access, id).then((choices) => ({
        data: choices?.helpers.filter((helper) => Object.hasOwn(choices.selected, helper.id)) ?? [],
      })),
  ])
  const markedGuestMedia = access.kind === 'visitor' ? await addGuestAnnotations(access, guestMedia) : guestMedia
  const marks = new Map(markedGuestMedia?.flatMap((item) => 'annotations' in item ? [[item.id, item.annotations] as const] : []))
  const comments = stories ?? []
  const associated = new Set(comments.flatMap((story) => story.assets.map(({ id }) => id)))
  const remaining = markedGuestMedia?.filter((item) => !associated.has(item.id)) ?? []
  const cover = photos?.find((item) => item.is_cover) ?? photos?.find((item) => item.preview_mime === 'image/webp')
  const coverUrl = cover ? `/api/medien/${cover.id}` : markedGuestMedia?.find((item) => item.preview_mime === 'image/webp')?.id
  const hero = cover ? coverUrl : coverUrl ? `/api/gastmedien/${coverUrl}` : null
  return <div className="page-stack">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Require fresh visitor authorization. */}
    <a className="text-link" href="/bautagebuch">Zum Bautagebuch</a>
    {hero && <figure className="panel overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- Enforce authorization in the image request. */}
      <img className="max-h-96 w-full object-cover" src={hero} alt={cover?.caption ?? ''} />
    </figure>}
    <JournalContent day={data} media={inlineMediaItems(photos ?? [], markedGuestMedia ?? [])} />
    {helpers && helpers.length > 0 && <section className="form-panel section-stack">
      <h2>Heute mit dabei</h2>
      <ul className="grid gap-1">{helpers.map((helper, index) => <li className="break-words" key={index}>{helper.name}</li>)}</ul>
    </section>}
    {photosError && <p className="notice notice-error" role="alert">Die Fotos konnten nicht geladen werden.</p>}
    {Boolean(photos?.length) && <section className="section-stack"><h2>Fotos zu diesem Bautag</h2><MediaGallery media={photos ?? []} /></section>}
    {(storiesError || guestMediaError) && <p className="notice notice-error" role="alert">Die Beiträge konnten nicht geladen werden.</p>}
    {Boolean(comments.length || remaining.length) && <section className="section-stack">
      <h2>Erlebnisse zu diesem Bautag</h2>
      <ul className="section-stack">{comments.map((story) => <li className="panel p-4 section-stack break-words" key={story.id}>
        {(story.author_name || story.contribution_date) && <p className="text-sm text-muted">
          {story.author_name && <strong>{story.author_name}</strong>}
          {story.author_name && story.contribution_date && ' · '}
          {story.contribution_date && <time dateTime={story.contribution_date}>{formatDate(story.contribution_date)}</time>}
        </p>}
        {story.message && <p className="whitespace-pre-wrap">{story.message}</p>}
        <GuestMediaList media={story.assets.map((asset) => ({
          ...asset, annotations: parseAnnotations(marks.get(asset.id)) ?? undefined,
        }))} />
      </li>)}</ul>
      {remaining.length > 0 && <GuestMediaList media={remaining} />}
    </section>}
    {access.kind === 'visitor' && <div className="flex flex-wrap gap-4">
      <Link href={`/beitragen?bautag=${id}`} prefetch={false} className="button">Beitrag hinzufügen</Link>
      <form action={leaveVisitorSession}><button className="button button-secondary" type="submit">Besuch beenden</button></form>
    </div>}
  </div>
}
