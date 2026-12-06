import type { MediaCard } from '@/lib/media-fields'

export function MediaGallery({ media, priority = false }: { media: MediaCard[]; priority?: boolean }) {
  return <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {media.map((item, index) => {
      const url = `/api/medien/${item.id}`
      return <li key={item.id} className="panel overflow-hidden">
        <figure>
          <a href={url} className="block" aria-label={item.caption ? `Foto in voller Vorschaugröße öffnen: ${item.caption}` : 'Foto in voller Vorschaugröße öffnen'}>
            {/* Same-origin requests must reauthorize every access. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={item.caption || ''} loading={priority && index === 0 ? 'eager' : 'lazy'} className="aspect-[4/3] w-full object-cover" />
          </a>
          {item.caption && <figcaption className="p-3 break-words">{item.caption}</figcaption>}
        </figure>
      </li>
    })}
  </ul>
}
