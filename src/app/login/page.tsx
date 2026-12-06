import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { login, logout } from '@/app/actions/auth'
import { ActionForm } from '@/components/action-form'
import { getProjectAdmin } from '@/lib/project'
import { supabaseConfig } from '@/lib/supabase/config'

export const metadata: Metadata = { title: 'Anmelden', robots: { index: false, follow: false } }

const messages: Record<string, string> = {
  required: 'Melde dich an, um den Projektbereich zu öffnen.',
  denied: 'Dein Konto hat keinen Zugriff auf dieses Projekt.',
  logout: 'Du bist abgemeldet.',
  'logout-error': 'Die Abmeldung ist fehlgeschlagen. Bitte versuche es erneut.',
}

export default async function Login({ searchParams }: {
  searchParams: Promise<{ status?: string }>
}) {
  const { status } = await searchParams
  const configured = Boolean(supabaseConfig())
  if (configured && status !== 'logout' && status !== 'logout-error' &&
      (await getProjectAdmin()).status === 'admin') {
    redirect('/admin')
  }
  const message = status && Object.hasOwn(messages, status) ? messages[status] : null

  return (
    <div className="auth-page page-stack">
      <div className="page-heading">
        <h1>Admin-Anmeldung</h1>
        <p>Der Projektbereich ist für eingeladene Admins zugänglich.</p>
      </div>
      {message && <p className="notice" role="status">{message}</p>}
      {!configured ? (
        <p className="notice">Die Anmeldung ist verfügbar, sobald Supabase eingerichtet ist.</p>
      ) : (
        <>
          <div className="form-panel">
            <ActionForm action={login} submit="Anmelden">
              <label className="field">
                E-Mail-Adresse
                <input name="email" type="email" autoComplete="username" required maxLength={254} />
              </label>
              <label className="field">
                Passwort
                <input name="password" type="password" autoComplete="current-password" required maxLength={1024} />
              </label>
            </ActionForm>
            <Link href="/passwort/vergessen" className="text-link mt-2">Passwort vergessen?</Link>
          </div>
          {(status === 'denied' || status === 'logout-error') && (
            <form action={logout}><button className="button button-secondary">Abmelden</button></form>
          )}
        </>
      )}
    </div>
  )
}
