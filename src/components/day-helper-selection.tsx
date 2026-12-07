'use client'

import { useActionState, useState, type Dispatch, type SetStateAction } from 'react'
import { Minus, Plus } from 'lucide-react'
import { addHelperFromDay } from '@/app/actions/helpers'
import { formatHours, sumHours, validHourText, type HelperChoice } from '@/lib/helper-fields'
import type { FormState } from '@/lib/form-state'

export function DayHelperSelection({ helpers, selected, hoursAvailable, published, onChange }: {
  helpers: HelperChoice[]; selected: Record<string, string>; hoursAvailable: boolean; published: boolean
  onChange: Dispatch<SetStateAction<Record<string, string>>>
}) {
  const [added, setAdded] = useState<HelperChoice[]>([])
  const [state, create, pending] = useActionState(async (_: FormState, values: FormData): Promise<FormState> => {
    try {
      const result = await addHelperFromDay(values.get('name'))
      const helper = result.helper
      if (!helper) return { error: result.error }
      setAdded((current) => [...current, helper])
      onChange((current) => ({ ...current, [helper.id]: '' }))
      return { success: 'Helferprofil angelegt und ausgewählt.' }
    } catch { return { error: 'Das Helferprofil konnte nicht angelegt werden. Versuche es erneut.' } }
  }, {})
  const newHelpers = helpers.concat(added.filter((helper) => !helpers.some(({ id }) => id === helper.id)))
  const available = newHelpers.filter((helper) => helper.is_active || Object.hasOwn(selected, helper.id))
  const values = Object.values(selected)
  const invalid = values.some((value) => !validHourText(value))
  const total = sumHours(values.map((value) => value && validHourText(value) ? Number(value) : null))

  function setHours(id: string, value: string) {
    onChange((current) => ({ ...current, [id]: value }))
  }

  return <fieldset className="section-stack">
    <legend className="font-semibold">Anwesende Helfer</legend>
    {published && <p className="text-sm text-muted">Eingeladene sehen die ausgewählten Namen nach dem Speichern.</p>}
    {hoursAvailable
      ? <p className="text-sm text-muted">Ganze Stunden von 0 bis 24. Lass das Feld leer, wenn die Stunden noch fehlen.</p>
      : <p className="notice">Für die Stundenerfassung fehlt das SQL-Upgrade. Die Anwesenheit lässt sich weiterhin speichern.</p>}
    {!available.length && <p>Es gibt noch keine aktiven Helferprofile.</p>}
    <div className="grid gap-2 sm:grid-cols-2">
      {available.map((helper) => {
        const checked = Object.hasOwn(selected, helper.id)
        const hours = selected[helper.id] ?? ''
        const valid = validHourText(hours)
        const errorId = `helper-hours-${helper.id}-error`
        return <div key={helper.id} className="panel min-w-0 px-3">
          <label className="check-field items-center break-words">
            <input type="checkbox" className="!size-6" checked={checked} disabled={pending}
              onChange={(event) => {
                const nextChecked = event.target.checked
                onChange((current) => {
                  const next = { ...current }
                  if (nextChecked) next[helper.id] = ''
                  else delete next[helper.id]
                  return next
                })
              }} />
            <span className="min-w-0 break-words">{helper.name}{!helper.is_active && ' (inaktiv)'}</span>
          </label>
          {checked && hoursAvailable && <div className="grid max-w-56 gap-1 pb-3">
            <label htmlFor={`helper-hours-${helper.id}`} className="text-sm font-semibold">Stunden</label>
            <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-stretch gap-1">
              <button type="button" className="button button-secondary !w-full !px-0" aria-label={`Eine Stunde weniger für ${helper.name}`}
                disabled={!valid || Number(hours) <= 0} onClick={() => setHours(helper.id, String(Number(hours) - 1))}><Minus size={18} aria-hidden /></button>
              <div className="field">
                <input id={`helper-hours-${helper.id}`} type="text" inputMode="numeric" autoComplete="off"
                  className="w-full text-center" aria-label={`Stunden für ${helper.name}`} aria-invalid={!valid || undefined}
                  aria-describedby={valid ? undefined : errorId} value={hours}
                  onChange={(event) => setHours(helper.id, event.target.value)} />
              </div>
              <button type="button" className="button button-secondary !w-full !px-0" aria-label={`Eine Stunde mehr für ${helper.name}`}
                disabled={!valid || Number(hours) >= 24} onClick={() => setHours(helper.id, String(Number(hours) + 1))}><Plus size={18} aria-hidden /></button>
            </div>
            {!valid && <p id={errorId} role="alert" className="text-sm text-red-800">Nur ganze Stunden von 0 bis 24.</p>}
          </div>}
        </div>
      })}
    </div>
    <p aria-live="polite">
      <strong>Anwesende Helfer {values.length}</strong>
      {hoursAvailable && <> · Eingetragene Stunden gesamt {invalid ? 'Eingabe prüfen' : formatHours(total.hours)}
        {!invalid && total.missing > 0 && total.hours !== null && ` · ${total.missing} noch nicht erfasst`}</>}
    </p>
    <details>
      <summary>Helferprofil anlegen</summary>
      <form className="section-stack" action={create}>
        <label className="field">Name des neuen Helfers<input name="name" required maxLength={120} disabled={pending} /></label>
        <button className="button button-secondary" disabled={pending}>Helfer anlegen und auswählen</button>
        {state.error && <p role="alert" className="notice notice-error">{state.error}</p>}
        {state.success && <p role="status">{state.success}</p>}
      </form>
    </details>
  </fieldset>
}
