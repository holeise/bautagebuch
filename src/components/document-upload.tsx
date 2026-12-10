'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { uploadDocument } from '@/lib/upload-document'
import { audioTypes, contactDocumentTypes, documentLimit, documentTypes, type DocumentOwner } from '@/lib/document-fields'
import { MeetingAudio } from './meeting-audio'

type SelectedFile = { file: File; id: string; error?: string }

export function DocumentUpload({ owner }: { owner: DocumentOwner }) {
  const [selected, setSelected] = useState<SelectedFile[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const router = useRouter()

  async function upload() {
    setBusy(true)
    setProgress(0)
    setMessage('')
    const failures: SelectedFile[] = []
    let saved = 0
    let reused = 0
    for (const [index, item] of selected.entries()) {
      try {
        const result = await uploadDocument(owner, item.id, item.file,
          (value) => setProgress((index * 100 + value) / selected.length))
        if (result.error) failures.push({ ...item, error: result.error })
        else { saved++; if (result.reused) reused++ }
      } catch {
        failures.push({ ...item, error: 'Die Verbindung wurde unterbrochen.' })
      }
    }
    setSelected(failures)
    setMessage(saved === 1 && reused ? 'Vorhandenes Dokument zugeordnet.' :
      saved === 1 ? 'Dokument gespeichert.' : saved > 1 ? `${saved} Dokumente ${reused ? 'zugeordnet' : 'gespeichert'}.` : '')
    setBusy(false)
    if (saved) router.refresh()
  }

  const types = owner.kind === 'contact' ? contactDocumentTypes : owner.kind === 'meeting' ? [...documentTypes, ...audioTypes] : documentTypes
  return <div className="section-stack">
    {owner.kind === 'meeting' && <MeetingAudio onRecorded={(file) => setSelected((items) => [...items.slice(0, 9), { file, id: crypto.randomUUID() }])} />}
    <label className="field">{owner.kind === 'contact' ? 'PDF, JPEG, PNG, WebP, HEIC/HEIF oder TXT bis 12 MiB' : owner.kind === 'meeting' ? 'PDF, JPEG, PNG oder Audio bis 12 MiB' : 'PDF, JPEG oder PNG bis 12 MiB'}
      <input type="file" multiple accept={types.join(',') + (owner.kind === 'contact' ? ',.pdf,.heic,.heif,.txt' : ',.pdf')} disabled={busy}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          setSelected(files.slice(0, 10).map((file) => ({
            file, id: crypto.randomUUID(), ...(file.size > documentLimit ? { error: 'Datei ist größer als 12 MiB.' } : {}),
          })))
          setMessage(files.length > 10 ? 'Bis zu zehn Dokumente pro Auswahl.' : '')
          event.target.value = ''
        }} />
    </label>
    {selected.length > 0 && <ul className="section-stack">{selected.map((item) => <li key={item.id} className="break-all">
      {item.file.name}
      {item.error && <p className="text-sm notice notice-error" role="alert">{item.error}</p>}
      {!busy && <button className="button button-secondary" type="button" onClick={() =>
        setSelected((current) => current.filter(({ id }) => id !== item.id))}>Aus Auswahl entfernen</button>}
    </li>)}</ul>}
    {busy && <progress aria-label="Dokumentupload" value={progress} max={100} />}
    <button type="button" className="button button-secondary" disabled={!selected.length || busy} onClick={upload}>
      {busy ? 'Wird hochgeladen und geprüft …' : selected.length > 1 ? 'Dokumente hochladen' : 'Dokument hochladen'}
    </button>
    {message && <p role="status">{message}</p>}
  </div>
}
