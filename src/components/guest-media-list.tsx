import Link from 'next/link'
import type { ArchiveStorage } from '@/lib/archive-fields'
import { MarkedPhoto } from './marked-photo'
import { PhotoMarkEditor } from './photo-mark-editor'
import type { Annotation } from '@/lib/photo-annotations'
import type { GuestPreviewMime } from '@/lib/guest-media-fields'

type Media = { id: string; preview_mime: GuestPreviewMime | null; original_name?: string; original_mime?: string; annotations?: Annotation[]; archive?: ArchiveStorage | 'unknown' }

export function GuestMediaContent({ item, caption = '' }: { item: Media; caption?: string }) {
  const url = `/api/gastmedien/${item.id}`
  if (item.preview_mime === 'video/mp4') return <video
    src={url} controls playsInline preload="none" aria-label={caption || 'Video zum Bautag'} className="w-full max-h-[34rem] rounded-lg" />
  if (item.preview_mime !== 'image/webp') return <p>Für dieses Original ist keine Web-Vorschau verfügbar.</p>
  return <a href={url} className="block rounded-lg" aria-label={caption ? `Foto öffnen: ${caption}` : 'Foto in voller Vorschaugröße öffnen'}>
    <MarkedPhoto id={item.id} alt={caption} marks={item.annotations} guest />
  </a>
}

export function GuestMediaList({ media, admin = false }: { media: Media[]; admin?: boolean }) {
  return <ul className="grid gap-3 sm:grid-cols-2">
    {media.map((item) => <li key={item.id} className="panel overflow-hidden section-stack p-3 break-words">
      {admin && item.original_mime?.startsWith('audio/') && (!item.archive || item.archive === 'online')
        ? <audio controls preload="none" src={`/api/gastmedien/${item.id}?anhoeren=1`} aria-label={item.original_name} />
        : <GuestMediaContent item={item} caption={admin ? item.original_name : undefined} />}
      {admin && <>
        {item.preview_mime === 'image/webp' && <details>
          <summary className="cursor-pointer min-h-11">Gastfoto markieren</summary>
          <PhotoMarkEditor id={item.id} initial={item.annotations ?? []} shared guest />
        </details>}
        <p>{item.original_name}</p>
        {!item.archive || item.archive === 'online'
          ? <a className="text-link" href={`/api/gastmedien/${item.id}?original=1`}>Privates Original laden</a>
          : <Link className="text-link" href="/admin/icloud">{item.archive === 'archive_only' ? 'Original nur im iCloud-Archiv' : 'Speicherstatus unter iCloud & Speicher'}</Link>}
      </>}
    </li>)}
  </ul>
}
