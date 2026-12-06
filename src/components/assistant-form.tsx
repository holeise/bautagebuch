'use client'

import { useActionState, useState } from 'react'
import { generateDraft } from '@/app/actions/assistant'
import { assistantModes } from '@/lib/assistant-fields'

export function AssistantForm({ host, limit, text, recordings, selected }: {
  host: string; limit: number; text: boolean; recordings: { id: string; original_name: string }[]; selected?: string
}) {
  const [mode, setMode] = useState(selected || !text ? 'transcribe' : 'day')
  const [input, setInput] = useState('')
  const [state, action, pending] = useActionState(generateDraft, {})
  return <section className="page-stack">
    <form className="form-panel section-stack" action={action}>
      <fieldset className="section-stack" disabled={pending}>
        <label className="field">Funktion<select name="mode" value={mode} onChange={(event) => setMode(event.target.value)}>
          {text && Object.entries(assistantModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          {!!recordings.length && <option value="transcribe">Aufnahme transkribieren</option>}
        </select></label>
        {mode === 'transcribe' ? <label className="field">Aufnahme<select name="audio" defaultValue={selected ?? ''} required>
          <option value="">Eine Aufnahme wählen</option>
          {recordings.map((item) => <option key={item.id} value={item.id}>{item.original_name}</option>)}
        </select></label> : <label className="field">Quellenmaterial
          <textarea name="input" value={input} onChange={(event) => setInput(event.target.value)} maxLength={8000} rows={10} required />
        </label>}
        <label className="check-field"><input type="checkbox" name="confirm" required />
          <span>Die ausgewählten Inhalte einmal an {host} übermitteln.</span>
        </label>
        <p>Bis zu {limit} Anfragen in 24 Stunden pro Projekt. Prüfe den Entwurf vor der weiteren Verwendung.</p>
        <button type="submit" className="button">{pending ? 'Entwurf wird erstellt …' : 'Entwurf erstellen'}</button>
      </fieldset>
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
      {state.success && <p role="status">{state.success}</p>}
    </form>
    {state.draft && <section className="form-panel section-stack">
      <h2>Entwurf zur Prüfung</h2>
      <label className="field">Ergebnis<textarea key={state.draft} defaultValue={state.draft} rows={10} /></label>
    </section>}
  </section>
}
