'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { beginDocument, registerDocument } from '@/app/actions/documents'
import { uploadDirect } from '@/lib/direct-upload'
import { documentTypes, type DocumentOwner } from '@/lib/document-fields'
import type { FormState } from '@/lib/form-state'

export function DocumentUpload({ owner }: { owner: DocumentOwner }) {
  const [selected, setSelected] = useState<{ file: File; id: string } | null>(null)
  const [state, setState] = useState<FormState>({})
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const router = useRouter()

  async function upload() {
    if (!selected) return
    setBusy(true)
    setProgress(0)
    setState({})
    try {
      const file = selected.file
      const start = await beginDocument(owner, selected.id, { name: file.name, size: file.size, mime: file.type })
      if (start.error) { setState({ error: start.error }); return }
      if (start.url && !await uploadDirect(start.url, file, file.type, setProgress, start.apiKey)) {
        setState({ error: 'Der Upload wurde unterbrochen. Versuche es erneut.' })
        return
      }
      const result = start.saved ? { success: 'Dokument gespeichert.' } : await registerDocument(selected.id)
      setState(result)
      if (result.success) { setSelected(null); router.refresh() }
    } catch { setState({ error: 'Die Verbindung wurde unterbrochen.' }) }
    finally { setBusy(false) }
  }
  return <div className="section-stack">
    <label className="field">PDF, JPEG oder PNG bis 12 MiB
      <input type="file" accept={documentTypes.join(',')} disabled={busy} onChange={(event) => {
        const file = event.target.files?.[0]
        if (file) setSelected({ file, id: crypto.randomUUID() })
        event.target.value = ''
        setState({})
      }} />
    </label>
    {selected && <p className="break-words">{selected.file.name}</p>}
    {busy && <progress aria-label="Dokumentupload" value={progress} max={100} />}
    <button type="button" className="button button-secondary" disabled={!selected || busy} onClick={upload}>
      {busy ? 'Wird hochgeladen und geprüft …' : 'Dokument hochladen'}
    </button>
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
    {state.success && <p role="status">{state.success}</p>}
  </div>
}
