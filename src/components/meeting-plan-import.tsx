'use client'

import { useState } from 'react'
import { documentLimit } from '@/lib/document-fields'
import { uploadDocument } from '@/lib/upload-document'

type Selection = { original: File; id: string; derivative?: File; previewId?: string }

export function MeetingPlanImport({ id, onImport }: { id: string; onImport: (file: { id: string; original_name: string }) => void }) {
  const [selected, setSelected] = useState<Selection | null>(null)
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [progress, setProgress] = useState<number | null>(null)

  async function renderPage(original: File, number: number) {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf-worker'
    const loading = pdfjs.getDocument({
      data: new Uint8Array(await original.arrayBuffer()),
      useWasm: false, useWorkerFetch: false, stopAtErrors: true,
      isImageDecoderSupported: false, maxImageSize: 24_000_000, canvasMaxAreaInBytes: 16_000_000,
    })
    try {
      const pdf = await loading.promise
      if (number > pdf.numPages) throw new Error(`Das PDF hat ${pdf.numPages} Seiten. Wähle eine vorhandene Seite.`)
      const sheet = await pdf.getPage(number)
      const natural = sheet.getViewport({ scale: 1 })
      const scale = 1800 / Math.max(natural.height, natural.width)
      const viewport = sheet.getViewport({ scale })
      if (!Number.isFinite(scale) || scale <= 0 || viewport.width < 1 || viewport.height < 1) {
        throw new Error('Das Seitenformat konnte nicht verarbeitet werden.')
      }
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await sheet.render({ canvas, viewport, annotationMode: pdfjs.AnnotationMode.DISABLE, background: '#ffffff' }).promise
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
      if (!blob) throw new Error('Die Seite konnte nicht als Bild gespeichert werden.')
      return new File([blob], `${original.name.replace(/\.pdf$/i, '').slice(0, 170)} – Seite ${number}.jpg`, { type: 'image/jpeg' })
    } finally {
      await loading.destroy()
    }
  }

  async function store() {
    if (!selected || !Number.isInteger(page) || page < 1) return
    setBusy(true)
    setProblem('')
    setNotice('Planelement wird vorbereitet …')
    try {
      const derivative = selected.derivative ?? await renderPage(selected.original, page)
      const previewId = selected.previewId ?? crypto.randomUUID()
      setSelected({ ...selected, derivative, previewId })
      const owner = { kind: 'meeting', id } as const
      setProgress(0)
      const original = await uploadDocument(owner, selected.id, selected.original, (value) => setProgress(value / 2))
      if (original.error) { setProblem(original.error); return }
      const preview = await uploadDocument(owner, previewId, derivative, (value) => setProgress(50 + value / 2))
      if (preview.error) { setProblem(preview.error); return }
      onImport({ id: previewId, original_name: derivative.name })
      setSelected(null)
      setNotice('Plan als Hintergrund ausgewählt. Die Besprechung speichert die Zuordnung.')
    } catch (error) {
      setProblem(error instanceof Error && error.message.startsWith('Das PDF hat') ? error.message
        : 'Diese PDF-Seite konnte nicht verarbeitet werden. Verwende ein ungeschütztes PDF oder ein Bild der Seite.')
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  return <details className="panel p-3 section-stack">
    <summary className="cursor-pointer min-h-11">PDF-Plan als Zeichenhintergrund übernehmen</summary>
    <p>Wähle die Seite für die Skizze. Das PDF bleibt als privater Anhang erhalten.</p>
    <label className="field">PDF-Plan auswählen
      <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => {
        const original = event.target.files?.[0]
        if (original && original.size > 0 && original.size <= documentLimit) {
          setSelected({ original, id: crypto.randomUUID() })
          setProblem('')
        } else {
          setSelected(null)
          setProblem('Wähle ein PDF bis 12 MiB.')
        }
        setNotice('')
        event.target.value = ''
      }} />
    </label>
    {selected && <p className="break-all">{selected.original.name}</p>}
    <label className="field">Seite<input type="number" min={1} max={10000} step={1} value={page} disabled={busy}
      onChange={(event) => {
        setPage(event.target.valueAsNumber || 1)
        if (selected) setSelected({ original: selected.original, id: selected.id })
      }} />
    </label>
    {progress !== null && <progress aria-label="Uploadfortschritt PDF-Plan" value={progress} max={100} />}
    <button className="button button-secondary" type="button" disabled={!selected || busy} onClick={store}>PDF-Seite als Hintergrund verwenden</button>
    {problem ? <p role="alert" className="notice notice-error">{problem}</p> : notice && <p role="status">{notice}</p>}
  </details>
}
