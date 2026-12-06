'use client'

import { useActionState, useState } from 'react'
import { finishArchiveRestore, registerArchiveClient, startArchiveRestore } from '@/app/actions/archive'
import { uploadDirect } from '@/lib/direct-upload'
import type { FormState } from '@/lib/form-state'

export function ArchivePairing() {
  const [state, action, pending] = useActionState(registerArchiveClient, {})
  const [message, setMessage] = useState('')
  return <section className="section-stack">
    <form action={action} className="section-stack">
      <label className="field">Name des MacBooks<input name="name" required maxLength={80} /></label>
      <button type="submit" className="button" disabled={pending}>{pending ? 'Wird erstellt …' : 'Mac-Zugang erstellen'}</button>
    </form>
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
    {state.token && <div className="section-stack">
      <p className="notice" role="status">{state.success} Das Token wird nach dem Erstellen einmal angezeigt.</p>
      <label className="field">Einmalig angezeigtes Token<input readOnly value={state.token} spellCheck={false} autoComplete="off" /></label>
      <button className="button button-secondary" type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(state.token!)
          setMessage('Token kopiert.')
        } catch { setMessage('Markiere das Token und kopiere es manuell.') }
      }}>Token kopieren</button>
      {message && <p role="status">{message}</p>}
    </div>}
  </section>
}

export function RestoreArchiveOriginal({ id, mime }: { id: string; mime: string }) {
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<FormState>({})
  async function restore() {
    if (!file) return
    setBusy(true)
    setProgress(0)
    setMessage({})
    try {
      const started = await startArchiveRestore(id, file.size, file.type.split(';')[0] || mime)
      if (!started.operation || started.error) {
        setMessage({ error: started.error ?? 'Die Wiederherstellung ist vorübergehend nicht verfügbar.' })
        return
      }
      if (started.url && !await uploadDirect(started.url, file, mime, setProgress, started.apiKey)) {
        setMessage({ error: 'Upload unterbrochen. Wiederhole den Vorgang mit derselben Datei.' })
        return
      }
      setMessage(await finishArchiveRestore(id, started.operation))
    } catch { setMessage({ error: 'Die Wiederherstellung wurde unterbrochen.' }) }
    finally { setBusy(false) }
  }
  return <div className="section-stack">
    <label className="field">Original aus Dateien oder iCloud Drive auswählen
      <input type="file" accept={mime} disabled={busy} onChange={(event) => {
        setFile(event.target.files?.[0] ?? null)
        setMessage({})
      }} />
    </label>
    {busy && <progress aria-label="Wiederherstellungsfortschritt" value={progress} max={100} />}
    <button className="button button-secondary" type="button" disabled={!file || busy} onClick={restore}>
      {busy ? 'Wird übertragen und geprüft …' : 'Original wiederherstellen'}
    </button>
    {message.error && <p className="notice notice-error" role="alert">{message.error}</p>}
    {message.success && <p role="status">{message.success}</p>}
  </div>
}
