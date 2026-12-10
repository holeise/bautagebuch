'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { finishGuestUpload, reserveGuestUpload } from '@/app/actions/guest-media'
import { uploadDirect } from '@/lib/direct-upload'
import { formatDate } from '@/lib/format'
import {
  acceptedGuestMedia, guestBatchLimit, guestFileCount, guestPrivateTypes, guestTypes, isPrivateGuestAttachment, mediaSizeLimit, type GuestMime,
} from '@/lib/guest-media-fields'
import type { JournalCard } from '@/lib/journal-fields'
import type { FormState } from '@/lib/form-state'

type Selection = { id: string; file: File; mime: GuestMime; status: string; progress: number; ready: boolean; failed?: boolean }
const fallbackTypes: Record<string, GuestMime> = {
  heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  pdf: 'application/pdf', m4a: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg',
}

function SelectedFilePreview({ selection }: { selection: Selection }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const objectUrl = URL.createObjectURL(selection.file)
    queueMicrotask(() => setUrl(objectUrl))
    return () => URL.revokeObjectURL(objectUrl)
  }, [selection.file])
  const [unavailable, setUnavailable] = useState(false)
  if (unavailable) return <p>Dieses Format kann auf diesem Gerät nicht lokal angezeigt werden.</p>
  if (!url) return null
  if (selection.mime === 'application/pdf') return <p>PDF für die private Prüfung</p>
  if (selection.mime.startsWith('audio/')) return <audio controls src={url} preload="none" aria-label={selection.file.name} />
  return selection.mime.startsWith('video/')
    ? <video src={url} controls preload="metadata" playsInline className="max-h-52 max-w-full" onError={() => setUnavailable(true)} />
    // eslint-disable-next-line @next/next/no-img-element -- Local object URL for the selected file.
    : <img src={url} alt={selection.file.name} className="max-h-52 max-w-full object-contain" onError={() => setUnavailable(true)} />
}

const savedNameKey = 'casa-contributor-name'

export function ContributionForm({ days, selected, batch, action, shared = false }: {
  days: JournalCard[]; selected: string; batch: string; shared?: boolean
  action: (_: FormState, values: FormData) => Promise<FormState>
}) {
  const [day, setDay] = useState(selected)
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  const [rememberName, setRememberName] = useState(false)
  const submitting = useRef(false)
  useEffect(() => {
    if (!shared) return
    try {
      const saved = localStorage.getItem(savedNameKey)
      if (saved) queueMicrotask(() => { setName(saved); setRememberName(true) })
    } catch { /* Storage is optional. */ }
  }, [shared])
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [selection, setSelection] = useState<Selection[]>([])
  const [selectionError, setSelectionError] = useState('')
  const selectedDay = days.find((item) => item.day_id === day)

  function update(id: string, changes: Partial<Selection>) {
    setSelection((items) => items.map((item) => item.id === id ? { ...item, ...changes } : item))
  }

  const [state, submit, pending] = useActionState(async (previous: FormState, values: FormData): Promise<FormState> => {
    try {
      if (shared && (!name.trim() || !message.trim())) return { error: 'Gib deinen Namen und einen Kommentar ein.' }
      if (!message.trim() && !selection.length) return { error: 'Schreibe eine Nachricht oder wähle mindestens eine Datei.' }
      for (const asset of selection) {
        if (!asset.ready) {
          try {
            update(asset.id, { status: 'Upload wird vorbereitet …', failed: false })
            const prepared = await reserveGuestUpload(batch, asset.id, { name: asset.file.name, mime: asset.mime, size: asset.file.size })
            if (prepared.error) {
              update(asset.id, { status: prepared.error, failed: true })
              return { error: 'Prüfe die ausgewählte Datei und versuche es erneut.' }
            }
            if (prepared.url) {
              update(asset.id, { status: 'Wird hochgeladen …', progress: 0 })
              const uploaded = await uploadDirect(prepared.url, asset.file, asset.mime, (progress) => update(asset.id, { progress }), prepared.apiKey)
              if (!uploaded) {
                update(asset.id, { status: 'Upload unterbrochen.', failed: true })
                return { error: 'Versuche es erneut. Bereits geprüfte Dateien werden übernommen.' }
              }
            }
            update(asset.id, { status: isPrivateGuestAttachment(asset.mime) ? 'Der Server prüft die private Datei …'
              : 'Der Server prüft die Datei und erstellt die Vorschau …' })
            const result = prepared.state ? { state: prepared.state, error: undefined } : await finishGuestUpload(batch, asset.id)
            if (result.error || !result.state) {
              update(asset.id, { status: result.error ?? 'Die Prüfung konnte nicht abgeschlossen werden.', failed: true })
              return { error: 'Eine Datei konnte nicht geprüft werden. Versuche es erneut oder entferne sie aus der Auswahl.' }
            }
            update(asset.id, { ready: true, progress: 100, status: result.state === 'ready'
              ? 'Geprüft und bereit zur Einreichung.'
              : isPrivateGuestAttachment(asset.mime) ? 'Geprüft und zur privaten Einreichung bereit.'
                : 'HEIC-Original wird privat eingereicht. Für eine sichtbare Vorschau kannst du eine JPEG-Kopie hinzufügen.' })
          } catch {
            update(asset.id, { status: 'Die Verbindung wurde unterbrochen.', failed: true })
            return { error: 'Der Beitrag wurde noch nicht gesendet. Versuche es erneut.' }
          }
        }
        values.append('asset', asset.id)
      }
      try {
        const result = await action(previous, values)
        if (result.success && shared) {
          try {
            if (rememberName) localStorage.setItem(savedNameKey, name.trim())
            else localStorage.removeItem(savedNameKey)
          } catch { /* Storage is optional. */ }
        }
        return result
      }
      catch { return { error: 'Die Übermittlung wurde unterbrochen. Versuche es erneut.' } }
    } finally { submitting.current = false }
  }, {})

  function choose(files: FileList | null) {
    if (!files?.length) return
    const next = [...selection]
    let used = next.reduce((sum, item) => sum + item.file.size, 0)
    const errors: string[] = []
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').at(-1)?.toLowerCase() ?? ''
      const mime = (guestTypes.includes(file.type as GuestMime) ? file.type : fallbackTypes[ext]) as GuestMime
      if (!guestTypes.includes(mime) || file.size < 1 || file.size > mediaSizeLimit(mime) || file.name.length > 200) {
        errors.push(`„${file.name}“ hat ein nicht unterstütztes Format oder überschreitet die Dateigröße.`)
      } else if (next.length >= guestFileCount || used + file.size > guestBatchLimit) {
        errors.push('Pro Beitrag sind zehn Dateien und insgesamt 120 MiB möglich.')
        break
      } else {
        next.push({ id: crypto.randomUUID(), file, mime, status: 'Ausgewählt', progress: 0, ready: false })
        used += file.size
      }
    }
    setSelection(next)
    setSelectionError(errors.join(' '))
  }

  if (state.success) return <div className="notice" role="status">{state.success}</div>

  return <form className="form-panel section-stack" action={submit} onSubmit={(event) => {
    if (submitting.current) { event.preventDefault(); return }
    submitting.current = true
  }}>
    <fieldset disabled={pending} className="section-stack">
      <label className="field">{shared ? 'Name' : 'Name (optional)'}<input name="name" autoComplete="name" required={shared} maxLength={120} value={name} onChange={(event) => {
        setName(event.target.value); setPreview(false)
      }} /></label>
      {shared && <label className="check-field"><input type="checkbox" checked={rememberName} onChange={(event) => {
        setRememberName(event.target.checked)
        if (!event.target.checked) {
          try { localStorage.removeItem(savedNameKey) } catch { /* Storage is optional. */ }
        }
      }} /><span>Namen auf diesem Gerät merken</span></label>}
      {days.length > 0 ? <label className="field">Bautag
        <select name="day" value={day} onChange={(event) => { setDay(event.target.value); setPreview(false) }}>
          <option value="">Eigenes Datum angeben</option>
          {days.map((item) => <option value={item.day_id} key={item.day_id}>{formatDate(item.day_date)} · {item.title}</option>)}
        </select>
      </label> : <input name="day" type="hidden" value="" />}
      {!day ? <label className="field">Datum<input name="date" type="date" min="1900-01-01" max="2200-12-31" required
        value={date} onChange={(event) => { setDate(event.target.value); setPreview(false) }} /></label>
        : <input name="date" type="hidden" value="" />}
      <label className="field">{shared ? 'Kommentar oder Erfahrung' : 'Deine Erfahrung oder Nachricht'}
        <textarea name="message" rows={6} maxLength={6000} required={shared || selection.length === 0} value={message} onChange={(event) => {
          setMessage(event.target.value); setPreview(false)
        }} />
      </label>
      <label className="field">Fotos und Videos aus Mediathek oder Dateien
        <input type="file" accept={acceptedGuestMedia} multiple onChange={(event) => {
          choose(event.target.files); event.target.value = ''
        }} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">Foto aufnehmen<input type="file" accept="image/*" capture="environment" onChange={(event) => {
          choose(event.target.files); event.target.value = ''
        }} /></label>
        <label className="field">Video aufnehmen<input type="file" accept="video/*" capture="environment" onChange={(event) => {
          choose(event.target.files); event.target.value = ''
        }} /></label>
      </div>
      {!shared && <label className="field">Private PDF- oder Audiodateien auswählen
        <input type="file" accept={guestPrivateTypes.join(',') + ',.pdf,.m4a,.mp3,.ogg,.webm'} multiple onChange={(event) => {
          choose(event.target.files); event.target.value = ''
        }} />
      </label>}
      <p className="text-sm text-muted">{shared ? 'Bis zu zehn Dateien (120 MiB insgesamt). Fotos bis 12 MiB, MP4/MOV bis 40 MiB.'
        : 'Bis zu zehn Dateien und 120 MiB pro Beitrag. Fotos, PDF und Audio bis 12 MiB, MP4/MOV bis 40 MiB. Bei längeren Videos zeigt die Web-Vorschau die erste Minute. Das Original bleibt privat erhalten.'}</p>
      {selectionError && <p className="notice notice-error break-words" role="alert">{selectionError}</p>}
      {selection.length > 0 && <ul className="section-stack">
        {selection.map((item) => <li key={item.id} className="panel section-stack p-3 break-words">
          <strong>{item.file.name}</strong>
          <p role={item.failed ? 'alert' : 'status'}>{item.status}</p>
          {(pending || item.ready) && <progress aria-label={`Uploadfortschritt für ${item.file.name}`} value={item.progress} max={100} />}
          {preview && <SelectedFilePreview selection={item} />}
          <button type="button" className="button button-secondary"
            onClick={() => setSelection((items) => items.filter((asset) => asset.id !== item.id))}>Datei entfernen</button>
        </li>)}
      </ul>}
      <p className="text-sm text-muted">{shared
        ? 'Nach Freigabe sehen Eingeladene deinen Namen, Kommentar und die Fotos oder Videos beim Bautag. Teile Aufnahmen anderer Personen nur mit deren Einwilligung.'
        : 'Text, Fotos und Videos können nach Prüfung mit dem Bautag geteilt werden. PDF-Dateien, Audio und der Name bleiben in der Verwaltung. Bitte teile personenbezogene Inhalte nur mit Einwilligung.'}</p>
      <button className="button button-secondary" type="button" disabled={!message.trim() && selection.length === 0} onClick={() => setPreview(!preview)}>
        {preview ? 'Vorschau schließen' : 'Vorschau ansehen'}
      </button>
      {preview && <section className="panel section-stack p-4">
        <h2>Vorschau</h2>
        {(date || selectedDay) && <p>{selectedDay ? selectedDay.title : formatDate(date)}</p>}
        <p className="whitespace-pre-wrap break-words">{message}</p>
      </section>}
      <button className="button" type="submit">{pending ? 'Wird geprüft und gesendet …' : shared ? 'Beitrag absenden' : 'Beitrag einreichen'}</button>
    </fieldset>
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
  </form>
}
