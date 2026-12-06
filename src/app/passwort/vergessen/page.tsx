import type { Metadata } from 'next'
import Link from 'next/link'
import { requestPasswordReset } from '@/app/actions/auth'
import { ActionForm } from '@/components/action-form'
import { authConfirmUrl } from '@/lib/auth-origin'
import { supabaseConfig } from '@/lib/supabase/config'

export const metadata: Metadata = { title: 'Passwort vergessen', robots: { index: false, follow: false } }

export const dynamic = 'force-dynamic'

export default function ForgotPassword() {
  const available = Boolean(supabaseConfig() && authConfirmUrl())

  return (
    <div className="auth-page page-stack">
      <div className="page-heading">
        <h1>Passwort vergessen</h1>
        <p>Fordere einen Link an, um ein neues Passwort zu setzen.</p>
      </div>
      {available ? (
        <div className="form-panel">
          <ActionForm action={requestPasswordReset} submit="Link anfordern">
            <label className="field">
              E-Mail-Adresse
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
          </ActionForm>
        </div>
      ) : <p className="notice">Der Passwort-Reset ist noch nicht eingerichtet.</p>}
      <Link href="/login" className="text-link">Zur Anmeldung</Link>
    </div>
  )
}
