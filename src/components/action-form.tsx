'use client'

import { useActionState } from 'react'
import type { ReactNode } from 'react'
import type { FormAction } from '@/lib/form-state'

export function ActionForm({
  action, children, submit, secondary = false, autoComplete,
}: {
  action: FormAction
  children: ReactNode
  submit: string
  secondary?: boolean
  autoComplete?: 'on' | 'off'
}) {
  const [state, formAction, pending] = useActionState(action, {})

  return (
    <form action={formAction} className="form-stack" autoComplete={autoComplete} aria-busy={pending}>
      {/* Keep values after action validation. */}
      <fieldset disabled={pending} className="form-stack">
        {children}
        <button className={secondary ? 'button button-secondary' : 'button'} type="submit">
          {pending ? 'Bitte warten …' : submit}
        </button>
      </fieldset>
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
      {state.success && <p className="notice" role="status">{state.success}</p>}
    </form>
  )
}
