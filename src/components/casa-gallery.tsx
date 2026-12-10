'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Film, ImageOff, X } from 'lucide-react'
import { formatDate } from '@/lib/format'
import type { CasaMedia } from '@/lib/casa-media'
import { MarkedPhoto } from './marked-photo'

export function CasaGallery({ media, admin }: { media: CasaMedia[]; admin: boolean }) {
  const [selected, setSelected] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const start = useRef<number | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const active = selected === null ? null : media[selected]
  const groups = new Map<string | null, { index: number; item: CasaMedia }[]>()
  media.forEach((item, index) => {
    const group = groups.get(item.day_id) ?? []
    group.push({ item, index })
    groups.set(item.day_id, group)
  })
  const open = Boolean(active)
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    if (!open && dialog.current?.open) dialog.current.close()
  }, [open])

  function step(direction: number) {
    setSelected((value) => value === null ? null : Math.max(0, Math.min(media.length - 1, value + direction)))
  }

  return <>
    {[...groups].map(([day, items]) => {
      const first = items[0].item
      return <section className="section-stack" key={day ?? 'unassigned'}>
        <h2>{day && first.day_date ? <a className="text-link" href={admin && !first.is_shared ? `/admin/bautagebuch/${day}` : `/bautagebuch/${day}`}>
          {formatDate(first.day_date)} · {first.day_title}
        </a> : 'Nicht zugeordnete Medien'}</h2>
        <div className="casa-photo-grid">
          {items.map(({ item, index }) => <button type="button" className="gallery-thumb" key={item.id}
            aria-label={item.preview_mime === 'video/mp4' ? `Video ${index + 1} öffnen` : `Foto ${index + 1} öffnen`}
            onClick={(event) => { opener.current = event.currentTarget; setSelected(index) }}>
            {!item.has_preview ? <span className="gallery-video"><ImageOff size={23} aria-hidden /> Original</span>
              : item.preview_mime === 'video/mp4' ? <span className="gallery-video"><Film size={28} aria-hidden /> Video</span> :
              // eslint-disable-next-line @next/next/no-img-element -- Authorized, same-origin derivative.
              <img src={`/api/${item.source === 'guest' ? 'gastmedien' : 'medien'}/${item.id}?format=klein`}
                alt={item.caption} loading="lazy" decoding="async" />}
          </button>)}
        </div>
      </section>
    })}
    <dialog ref={dialog} className="gallery-dialog" aria-label="Medien in Vollbild"
      onClose={() => { setSelected(null); opener.current?.focus() }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') step(-1)
        if (event.key === 'ArrowRight') step(1)
      }}>
      {active && <div className="section-stack">
        <div className="flex items-center justify-between gap-2">
          <span role="status">{selected! + 1} / {media.length}</span>
          <button type="button" className="button button-secondary" onClick={() => dialog.current?.close()}><X size={20} aria-hidden /> Schließen</button>
        </div>
        <div className="gallery-stage" onTouchStart={(event) => {
          start.current = event.touches.length === 1 ? event.touches[0].clientX : null
        }} onTouchCancel={() => { start.current = null }} onTouchEnd={(event) => {
          if (start.current === null || active.preview_mime === 'video/mp4') return
          const distance = event.changedTouches[0].clientX - start.current
          start.current = null
          if (Math.abs(distance) > 48) step(distance < 0 ? 1 : -1)
        }}>
          {!active.has_preview ? <div className="panel m-3 p-4">
            <p>Für dieses Original ist keine Web-Vorschau verfügbar.</p>
            <a className="text-link" href={active.source === 'guest' ? '/admin/medieneingang' : '/admin/medien'}>Original in der Verwaltung öffnen</a>
          </div> : active.preview_mime === 'video/mp4'
            ? <video key={active.id} controls playsInline preload="none" aria-label={active.caption || 'Bautagsvideo'}
              src={`/api/${active.source === 'guest' ? 'gastmedien' : 'medien'}/${active.id}`} />
            : <MarkedPhoto key={active.id} id={active.id} alt={active.caption || 'Foto zum Bautag'} marks={active.annotations}
              guest={active.source === 'guest'} eager />}
        </div>
        {active.caption && <p>{active.caption}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className="button button-secondary" type="button" aria-label="Vorheriges Medium" disabled={selected === 0} onClick={() => step(-1)}><ChevronLeft aria-hidden /></button>
          {active.day_id && <a className="text-link" href={admin && !active.is_shared ? `/admin/bautagebuch/${active.day_id}` : `/bautagebuch/${active.day_id}`}>Zum Bautag</a>}
          <button className="button button-secondary" type="button" aria-label="Nächstes Medium" disabled={selected === media.length - 1} onClick={() => step(1)}><ChevronRight aria-hidden /></button>
        </div>
      </div>}
    </dialog>
  </>
}
