'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useRouter } from 'next/navigation'
import { MeetingPlanImport } from './meeting-plan-import'
import { saveMeetingNotes } from '@/app/actions/meetings'
import { inkColors, type Point } from '@/lib/photo-annotations'
import { maxStrokePoints, maxStrokes, parseSketch, strokeWidths, type SketchStroke } from '@/lib/meeting-fields'

type Notes = { notes: string; sketch: SketchStroke[]; background: string }

function coordinates(event: PointerEvent<SVGSVGElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect()
  const fit = (value: number) => Math.round(Math.min(1000, Math.max(0, value * 1000)))
  return { x: fit((event.clientX - rect.left) / rect.width), y: fit((event.clientY - rect.top) / rect.height) }
}

export function MeetingSketch({ id, initial, version, backgrounds }: {
  id: string; initial: Notes; version: number; backgrounds: { id: string; original_name: string }[]
}) {
  const router = useRouter()
  const [newPlans, setNewPlans] = useState<typeof backgrounds>([])
  const [penOnly, setPenOnly] = useState(false)
  const [notes, setNotes] = useState(initial.notes)
  const [background, setBackground] = useState(initial.background)
  const [history, setHistory] = useState({ past: [] as SketchStroke[][], current: parseSketch(initial.sketch) ?? [], future: [] as SketchStroke[][] })
  const [saved, setSaved] = useState({ version, value: initial })
  const [draftStroke, setDraftStroke] = useState<SketchStroke | null>(null)
  const [ink, setInk] = useState<SketchStroke['ink']>('espresso')
  const [width, setWidth] = useState(9)
  const [erase, setErase] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const line = useRef<{ pointer: number; stroke: SketchStroke } | null>(null)
  const value = { notes, sketch: history.current, background }
  const dirty = JSON.stringify(value) !== JSON.stringify(saved.value)

  function edit(next: SketchStroke[]) {
    setHistory((state) => ({ past: [...state.past.slice(-24), state.current], current: next, future: [] }))
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const result = await saveMeetingNotes(id, saved.version, value)
      if (result.version === undefined) setError(result.error ?? 'Speicherung fehlgeschlagen.')
      else setSaved({ version: result.version, value })
    } catch { setError('Die Verbindung wurde unterbrochen.') }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (!dirty || busy || error || draftStroke) return
    const timer = window.setTimeout(() => { void save() }, 1000)
    return () => window.clearTimeout(timer)
  })

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  return <section className="form-panel section-stack">
    <h2>Notizen und Skizze</h2>
    <label className="field">Textnotizen<textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={8} maxLength={25000} /></label>
    <label className="field">Hintergrund der Zeichenfläche
      <select value={background} onChange={(event) => setBackground(event.target.value)}>
        <option value="">Ohne Hintergrund</option>
        {[...backgrounds, ...newPlans.filter((plan) => !backgrounds.some((item) => item.id === plan.id))].map((image) => <option key={image.id} value={image.id}>{image.original_name}</option>)}
      </select>
    </label>
    <MeetingPlanImport id={id} onImport={(asset) => {
      setNewPlans((plans) => [...plans, asset])
      setBackground(asset.id)
      router.refresh()
    }} />
    <label className="check-field"><input type="checkbox" checked={penOnly} onChange={(event) => setPenOnly(event.target.checked)} />
      <span>Fingerkontakte auf der Zeichenfläche ignorieren</span></label>
    <div className="flex flex-wrap gap-3">
      <label className="field">Stiftfarbe<select value={ink} onChange={(event) => setInk(event.target.value as SketchStroke['ink'])}>
        {Object.keys(inkColors).map((name) => <option value={name} key={name}>{name}</option>)}
      </select></label>
      <label className="field">Strichstärke<select value={width} onChange={(event) => setWidth(Number(event.target.value))}>
        {strokeWidths.map((size) => <option key={size} value={size}>{size}</option>)}
      </select></label>
      <button type="button" className="button button-secondary self-end" aria-pressed={erase} onClick={() => setErase(!erase)}>
        {erase ? 'Radierer aktiv' : 'Radierer'}
      </button>
    </div>
    <p className="text-sm text-muted">Zeichne mit Finger, Stift oder Maus. Tippe mit dem Radierer auf einen Strich, um ihn zu entfernen.</p>
    <div className="panel relative aspect-[4/3] overflow-hidden">
      {background && <>
        {/* eslint-disable-next-line @next/next/no-img-element -- Private authorized background. */}
        <img src={`/admin/dokumente/${background}?ansicht=1`} alt="" className="absolute inset-0 h-full w-full object-contain" />
      </>}
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none cursor-crosshair"
        role="img" aria-label="Zeichenfläche für Besprechungsnotizen"
        onPointerDown={(event) => {
          if ((penOnly && event.pointerType === 'touch') || line.current || event.button !== 0 || erase || history.current.length >= maxStrokes) return
          const stroke = { ink, width, points: [coordinates(event)] }
          line.current = { pointer: event.pointerId, stroke }
          event.currentTarget.setPointerCapture(event.pointerId)
          setDraftStroke(stroke)
        }}
        onPointerMove={(event) => {
          const active = line.current
          if (!active || active.pointer !== event.pointerId) return
          const next = coordinates(event)
          const points = active.stroke.points
          active.stroke = { ...active.stroke, points: [...points.slice(0, maxStrokePoints - 1), next] }
          setDraftStroke(active.stroke)
        }}
        onPointerUp={(event) => {
          if (line.current?.pointer !== event.pointerId) return
          edit([...history.current, line.current.stroke])
          line.current = null
          setDraftStroke(null)
        }}
        onPointerCancel={() => { line.current = null; setDraftStroke(null) }}>
        {[...history.current, ...(draftStroke ? [draftStroke] : [])].map((stroke, index) =>
          <polyline key={index} points={stroke.points.map(({ x, y }) => `${x},${y}`).join(' ')}
            fill="none" stroke={inkColors[stroke.ink]} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round"
            onPointerDown={erase ? (event) => {
              if (!penOnly || event.pointerType !== 'touch') edit(history.current.filter((_, position) => position !== index))
            } : undefined} />)}
      </svg>
    </div>
    <div className="flex flex-wrap gap-3">
      <button type="button" className="button button-secondary" disabled={!history.past.length} onClick={() =>
        setHistory({ past: history.past.slice(0, -1), current: history.past.at(-1)!, future: [history.current, ...history.future] })}>Rückgängig</button>
      <button type="button" className="button button-secondary" disabled={!history.future.length} onClick={() =>
        setHistory({ past: [...history.past, history.current], current: history.future[0], future: history.future.slice(1) })}>Wiederholen</button>
      <button type="button" className="button" disabled={!dirty || busy} onClick={save}>Notizen speichern</button>
    </div>
    {history.current.length > 0 && <details>
      <summary className="cursor-pointer min-h-11">Einzelne Striche bearbeiten</summary>
      <ol className="section-stack">
        {history.current.map((stroke, index) => <li className="panel p-3" key={index}>
          <div className="flex flex-wrap gap-3 items-end">
            <label className="field">{`Farbe für Strich ${index + 1}`}
              <select value={stroke.ink} onChange={(event) => {
                const color = event.target.value as SketchStroke['ink']
                edit(history.current.map((item, position) => position === index ? { ...item, ink: color } : item))
              }}>
                {Object.keys(inkColors).map((name) => <option value={name} key={name}>{name}</option>)}
              </select>
            </label>
            <label className="field">{`Stärke für Strich ${index + 1}`}
              <select value={stroke.width} onChange={(event) => {
                const weight = Number(event.target.value)
                edit(history.current.map((item, position) => position === index ? { ...item, width: weight } : item))
              }}>
                {strokeWidths.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <button type="button" className="button button-secondary" onClick={() =>
              edit(history.current.filter((_, position) => position !== index))}>Strich {index + 1} entfernen</button>
          </div>
        </li>)}
      </ol>
    </details>}
    {history.current.length >= maxStrokes && <p>Maximal 100 Striche. Entferne einen Strich, um weiterzuzeichnen.</p>}
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <p role="status">{busy ? 'Wird gespeichert …' : dirty ? 'Änderungen werden automatisch gespeichert.' : 'Notizen gespeichert.'}</p>
  </section>
}
