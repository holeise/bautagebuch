'use client'

import { useActionState, useState } from 'react'
import { formatDate } from '@/lib/format'
import type { JournalCard } from '@/lib/journal-fields'
import type { FormState } from '@/lib/form-state'

export function ContributionForm({ days, selected, action }: {
  days: JournalCard[]; selected: string
  action: (_: FormState, values: FormData) => Promise<FormState>
}) {
  const [state, submit, pending] = useActionState(action, {})
  const [day, setDay] = useState(selected)
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const selectedDay = days.find((item) => item.day_id === day)

  if (state.success) return <div className="notice" role="status">{state.success}</div>

  return <form className="form-panel section-stack" action={submit}>
    <fieldset disabled={pending} className="section-stack">
      <label className="field">Name (optional)<input name="name" maxLength={120} value={name} onChange={(event) => {
        setName(event.target.value); setPreview(false)
      }} /></label>
      {days.length > 0 ? <label className="field">Bautag
        <select name="day" value={day} onChange={(event) => { setDay(event.target.value); setPreview(false) }}>
          <option value="">Eigenes Datum angeben</option>
          {days.map((item) => <option value={item.day_id} key={item.day_id}>{formatDate(item.day_date)} · {item.title}</option>)}
        </select>
      </label> : <input name="day" type="hidden" value="" />}
      {!day ? <label className="field">Datum<input name="date" type="date" min="1900-01-01" max="2200-12-31" required
        value={date} onChange={(event) => { setDate(event.target.value); setPreview(false) }} /></label>
        : <input name="date" type="hidden" value="" />}
      <label className="field">Deine Erfahrung oder Nachricht
        <textarea name="message" rows={6} maxLength={6000} required value={message} onChange={(event) => {
          setMessage(event.target.value); setPreview(false)
        }} />
      </label>
      <p className="text-sm text-muted">Der Text kann nach Prüfung mit dem Bautag geteilt werden. Der Name bleibt in der Verwaltung. Bitte teile personenbezogene Inhalte nur mit Einwilligung.</p>
      <button className="button button-secondary" type="button" disabled={!message.trim()} onClick={() => setPreview(!preview)}>
        {preview ? 'Vorschau schließen' : 'Vorschau ansehen'}
      </button>
      {preview && <section className="panel section-stack p-4">
        <h2>Vorschau</h2>
        {(date || selectedDay) && <p>{selectedDay ? selectedDay.title : formatDate(date)}</p>}
        <p className="whitespace-pre-wrap break-words">{message}</p>
      </section>}
      <button className="button" type="submit">{pending ? 'Wird gesendet …' : 'Beitrag einreichen'}</button>
    </fieldset>
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
  </form>
}
