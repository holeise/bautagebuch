import type { GuestPreviewMime } from '@/lib/guest-media-fields'

type Media = { id: string; preview_mime: GuestPreviewMime | null; original_name?: string }

export function GuestMediaContent({ item, caption = '' }: { item: Media; caption?: string }) {
  const url = `/api/gastmedien/${item.id}`
  if (item.preview_mime === 'video/mp4') return <video
    src={url} controls playsInline preload="none" aria-label={caption || 'Video zum Bautag'} className="w-full max-h-[34rem] rounded-lg" />
  if (item.preview_mime !== 'image/webp') return <p>Für dieses Original ist keine Web-Vorschau verfügbar.</p>
  return <a href={url} className="block rounded-lg" aria-label={caption ? `Foto öffnen: ${caption}` : 'Foto in voller Vorschaugröße öffnen'}>
    {/* eslint-disable-next-line @next/next/no-img-element -- Same-origin image responses reauthorize every access. */}
    <img src={url} alt={caption} loading="lazy" className="max-h-[34rem] w-full rounded-lg object-contain" />
  </a>
}

export function GuestMediaList({ media, admin = false }: { media: Media[]; admin?: boolean }) {
  return <ul className="grid gap-3 sm:grid-cols-2">
    {media.map((item) => <li key={item.id} className="panel overflow-hidden section-stack p-3 break-words">
      <GuestMediaContent item={item} caption={admin ? item.original_name : undefined} />
      {admin && <>
        <p>{item.original_name}</p>
        <a className="text-link" href={`/api/gastmedien/${item.id}?original=1`}>Privates Original laden</a>
      </>}
    </li>)}
  </ul>
}
