'use client'

import { useEffect, useRef, useState } from 'react'
import { audioTypes, documentLimit } from '@/lib/document-fields'

export function MeetingAudio({ onRecorded }: { onRecorded: (file: File) => void }) {
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const limit = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mounted = useRef(true)
  const [consent, setConsent] = useState(false)
  const [state, setState] = useState('idle')
  const [preview, setPreview] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (limit.current) clearTimeout(limit.current)
      stream.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  useEffect(() => {
    if (!preview) return
    const objectUrl = URL.createObjectURL(preview)
    queueMicrotask(() => setUrl(objectUrl))
    return () => URL.revokeObjectURL(objectUrl)
  }, [preview])

  async function begin() {
    if (!consent || state !== 'idle') return
    setError('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Dieser Browser kann keine Aufnahmen erstellen. Wähle eine Audiodatei aus Dateien.')
      return
    }
    const selected = audioTypes.find((format) => MediaRecorder.isTypeSupported(format))
    if (!selected) {
      setError('Dieser Browser bietet kein unterstütztes Aufnahmeformat. Du kannst eine Audiodatei auswählen.')
      return
    }
    setState('starting')
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current) { microphone.getTracks().forEach((track) => track.stop()); return }
      stream.current = microphone
      const next = new MediaRecorder(microphone, { mimeType: selected, audioBitsPerSecond: 64_000 })
      recorder.current = next
      const chunks: Blob[] = []
      let bytes = 0
      let failure = ''
      const stop = () => { if (next.state !== 'inactive') next.stop() }
      next.ondataavailable = ({ data }) => {
        bytes += data.size
        if (bytes > documentLimit) { failure = 'Die Aufnahme überschreitet 12 MiB.'; stop() }
        else if (data.size) chunks.push(data)
      }
      next.onerror = () => { failure = 'Die Audioaufnahme wurde unterbrochen.'; stop() }
      next.onstop = () => {
        if (limit.current) clearTimeout(limit.current)
        microphone.getTracks().forEach((track) => track.stop())
        recorder.current = null
        if (!mounted.current) return
        setState('idle')
        if (failure || !bytes) { setError(failure || 'Die Aufnahme enthält keine Audiodaten.'); return }
        const ext = { 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3' }[selected]
        const file = new File(chunks, `besprechung-${Date.now()}.${ext}`, { type: selected })
        setPreview(file)
        onRecorded(file)
      }
      next.start(1000)
      limit.current = setTimeout(stop, 12 * 60 * 1000)
      setState('recording')
    } catch {
      stream.current?.getTracks().forEach((track) => track.stop())
      recorder.current = null
      setState('idle')
      setError('Das Mikrofon konnte nicht geöffnet werden. Prüfe die Browserberechtigung oder wähle eine Datei.')
    }
  }

  return <section className="section-stack">
    <h3>Sprachaufnahme</h3>
    <label className="check-field"><input type="checkbox" checked={consent} disabled={state !== 'idle'} onChange={(event) => setConsent(event.target.checked)} />
      <span>Alle Beteiligten haben der Aufnahme zugestimmt.</span>
    </label>
    {state === 'recording' ? <>
      <p className="notice" role="status">Aufnahme läuft · maximal 12 Minuten</p>
      <button type="button" className="button" onClick={() => recorder.current?.stop()}>Aufnahme beenden</button>
    </> : <button type="button" className="button button-secondary" disabled={!consent || state !== 'idle'} onClick={begin}>
      {state === 'starting' ? 'Mikrofon wird geöffnet …' : 'Aufnahme starten'}
    </button>}
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {preview && url && <audio src={url} controls preload="metadata" aria-label="Aufgenommene Notiz" />}
  </section>
}
