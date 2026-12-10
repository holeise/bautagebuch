import { MarkedPhoto } from './marked-photo'
import type { MediaCard } from '@/lib/media-fields'

export function MediaGallery({ media, priority = false }: { media: MediaCard[]; priority?: boolean }) {
  return <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {media.map((item, index) => {
      const url = `/api/medien/${item.id}`
      return <li key={item.id} className="panel overflow-hidden">
        <figure>
          {item.preview_mime === 'video/mp4'
            ? <video src={url} controls playsInline preload="none" aria-label={item.caption || 'Video zum Bautag'} className="w-full max-h-[34rem] rounded-lg" />
            : <a href={url} className="block" aria-label={item.caption ? `Foto in voller Vorschaugröße öffnen: ${item.caption}` : 'Foto in voller Vorschaugröße öffnen'}>
            <MarkedPhoto id={item.id} alt={item.caption || ''} marks={item.annotations} cropped eager={priority && index === 0} />
          </a>}
          {item.caption && <figcaption className="p-3 break-words">{item.caption}</figcaption>}
        </figure>
      </li>
    })}
  </ul>
}
