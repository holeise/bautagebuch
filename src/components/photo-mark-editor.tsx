'use client'

import { useRef, useState, type PointerEvent } from 'react'
import { saveGuestAnnotations, savePhotoAnnotations } from '@/app/actions/media'
import { inkColors, maxAnnotations, maxPoints, parseAnnotations, tools, type Annotation, type Point } from '@/lib/photo-annotations'
import { PhotoMarks } from './photo-marks'
import type { FormState } from '@/lib/form-state'

function point(event: PointerEvent<SVGSVGElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect()
  const clamp = (value: number) => Math.round(Math.max(0, Math.min(1000, value * 1000)))
  return { x: clamp((event.clientX - bounds.left) / bounds.width), y: clamp((event.clientY - bounds.top) / bounds.height) }
}

export function PhotoMarkEditor({ id, initial, shared, guest = false }: { id: string; initial: Annotation[]; shared: boolean; guest?: boolean }) {
  const [marks, setMarks] = useState(parseAnnotations(initial) ?? [])
  const [kind, setKind] = useState<Annotation['kind']>('line')
  const [ink, setInk] = useState<Annotation['ink']>('terrakotta')
  const [text, setText] = useState('')
  const [active, setActive] = useState<Annotation | null>(null)
  const [status, setStatus] = useState<FormState>({})
  const [busy, setBusy] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const pointer = useRef<number | null>(null)
  const stroke = useRef<Annotation | null>(null)

  async function save() {
    setBusy(true)
    try { setStatus(await (guest ? saveGuestAnnotations : savePhotoAnnotations)(id, marks, acknowledged)) }
    catch { setStatus({ error: 'Die Markierungen konnten gerade nicht gespeichert werden.' }) }
    finally { setBusy(false); setAcknowledged(false) }
  }

  return <section className="section-stack">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">Werkzeug
        <select value={kind} onChange={(event) => setKind(event.target.value as Annotation['kind'])}>
          {Object.entries(tools).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>
      <label className="field">Farbe
        <select value={ink} onChange={(event) => setInk(event.target.value as Annotation['ink'])}>
          {Object.keys(inkColors).map((key) => <option value={key} key={key}>{key[0].toUpperCase() + key.slice(1)}</option>)}
        </select>
      </label>
    </div>
    {kind === 'text' && <label className="field">Beschriftung
      <input maxLength={100} value={text} onChange={(event) => setText(event.target.value)} />
    </label>}
    <p className="text-sm text-muted">Zeichne mit Finger, Stift oder Maus. Bei Text tippe auf die gewünschte Stelle.</p>
    <div className="relative overflow-hidden rounded-lg">
      {/* eslint-disable-next-line @next/next/no-img-element -- Private same-origin image. */}
      <img src={`/api/${guest ? 'gastmedien' : 'medien'}/${id}`} alt="Foto zum Markieren" className="block h-auto w-full" loading="lazy" />
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none cursor-crosshair"
        role="img" aria-label="Zeichenfläche für Bildmarkierungen"
        onPointerDown={(event) => {
          if (busy || pointer.current !== null || event.button !== 0 || marks.length >= maxAnnotations) return
          if (kind === 'text' && !text.trim()) { setStatus({ error: 'Gib zuerst eine Beschriftung ein.' }); return }
          const start = point(event)
          const next = { kind, ink, points: kind === 'arrow' ? [start, start] : [start], text }
          pointer.current = event.pointerId
          stroke.current = next
          event.currentTarget.setPointerCapture(event.pointerId)
          setActive(next)
          setStatus({})
        }}
        onPointerMove={(event) => {
          const saved = stroke.current
          if (pointer.current !== event.pointerId || !saved || saved.kind === 'text') return
          const next = point(event)
          const points = saved.kind === 'arrow' ? [saved.points[0], next]
            : saved.points.length < maxPoints ? [...saved.points, next] : [...saved.points.slice(0, -1), next]
          stroke.current = { ...saved, points }
          setActive(stroke.current)
        }}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return
          const finished = stroke.current
          pointer.current = null
          stroke.current = null
          setActive(null)
          if (finished) setMarks((items) => [...items, finished])
        }}
        onPointerCancel={() => { pointer.current = null; stroke.current = null; setActive(null) }}>
        <PhotoMarks marks={active ? [...marks, active] : marks} />
      </svg>
    </div>
    {marks.length >= maxAnnotations && <p>Maximal 40 Markierungen je Foto.</p>}
    {marks.length > 0 && <ul className="flex flex-wrap gap-2">
      {marks.map((mark, index) => <li key={index}>
        <button type="button" className="button button-secondary" disabled={busy}
          onClick={() => setMarks(marks.filter((_, position) => position !== index))}>
          {tools[mark.kind]} {index + 1} entfernen
        </button>
      </li>)}
    </ul>}
    {shared && <label className="check-field"><input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
      <span>Markierungen dürfen mit der freigegebenen Vorschau für eingeladene Besucher angezeigt werden.</span>
    </label>}
    <button className="button" type="button" disabled={busy || (shared && !acknowledged)} onClick={save}>Markierungen speichern</button>
    {status.error && <p className="notice notice-error" role="alert">{status.error}</p>}
    {status.success && <p role="status">{status.success}</p>}
  </section>
}
