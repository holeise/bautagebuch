'use client'

import { useActionState, useState } from 'react'
import { addHelperFromDay } from '@/app/actions/helpers'
import type { HelperChoice } from '@/lib/helper-fields'
import type { FormState } from '@/lib/form-state'

export function DayHelperSelection({ helpers, selected, published, onChange }: {
  helpers: HelperChoice[]; selected: string[]; published: boolean; onChange: (ids: string[]) => void
}) {
  const [added, setAdded] = useState<HelperChoice[]>([])
  const [state, create, pending] = useActionState(async (_: FormState, values: FormData): Promise<FormState> => {
    try {
      const result = await addHelperFromDay(values.get('name'))
      const helper = result.helper
      if (!helper) return { error: result.error }
      setAdded((current) => [...current, helper])
      onChange([...selected, helper.id].sort())
      return { success: 'Helferprofil angelegt und ausgewählt.' }
    } catch { return { error: 'Das Helferprofil konnte nicht angelegt werden. Versuche es erneut.' } }
  }, {})
  const newHelpers = helpers.concat(added.filter((helper) => !helpers.some(({ id }) => id === helper.id)))
  const available = newHelpers.filter((helper) => helper.is_active || selected.includes(helper.id))

  return <fieldset className="section-stack">
    <legend className="font-semibold">Anwesende Helfer</legend>
    {published && <p className="text-sm text-muted">Eingeladene sehen die ausgewählten Namen nach dem Speichern.</p>}
    {!available.length && <p>Es gibt noch keine aktiven Helferprofile.</p>}
    <div className="grid gap-2 sm:grid-cols-2">
      {available.map((helper) => <label key={helper.id} className="check-field panel px-3 items-center break-words">
        <input type="checkbox" className="!size-6" checked={selected.includes(helper.id)} disabled={pending}
          onChange={(event) => onChange(event.target.checked ? [...selected, helper.id].sort() : selected.filter((id) => id !== helper.id))} />
        <span className="min-w-0 break-words">{helper.name}{!helper.is_active && ' (inaktiv)'}</span>
      </label>)}
    </div>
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
