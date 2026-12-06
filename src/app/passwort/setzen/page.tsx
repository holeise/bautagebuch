import type { Metadata } from 'next'
import Link from 'next/link'
import { setPassword } from '@/app/actions/auth'
import { ActionForm } from '@/components/action-form'
import { sessionClient } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'Passwort setzen', robots: { index: false, follow: false } }

export const dynamic = 'force-dynamic'

export default async function SetPassword() {
  const client = await sessionClient()
  const session = await client?.auth.getUser()

  return (
    <div className="auth-page page-stack">
      <div className="page-heading"><h1>Passwort setzen</h1></div>
      {session?.data.user && !session.error ? (
        <div className="form-panel">
          <ActionForm action={setPassword} submit="Passwort speichern">
            <label className="field">
              Neues Passwort
              <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
              <small>Mindestens 12 Zeichen</small>
            </label>
            <label className="field">
              Passwort wiederholen
              <input name="repeatPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
            </label>
          </ActionForm>
        </div>
      ) : (
        <>
          <p className="notice">Öffne zuerst deinen Einladungs- oder Passwort-Link.</p>
          <Link href="/passwort/vergessen" className="text-link">Passwort-Link anfordern</Link>
        </>
      )}
    </div>
  )
}
