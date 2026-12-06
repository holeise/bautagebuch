import type { Metadata } from 'next'
import Link from 'next/link'
import { confirmEmailLink } from '@/app/actions/auth'
import { ActionForm } from '@/components/action-form'
import { supabaseConfig } from '@/lib/supabase/config'

export const metadata: Metadata = { title: 'E-Mail-Link bestätigen', robots: { index: false, follow: false } }

export default async function Confirm({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; type?: string }>
}) {
  const { token_hash: tokenHash, type } = await searchParams
  const valid = supabaseConfig() && typeof tokenHash === 'string' && tokenHash.length > 0 &&
    tokenHash.length <= 512 && (type === 'invite' || type === 'recovery')

  return (
    <div className="auth-page page-stack">
      <div className="page-heading">
        <h1>{type === 'invite' ? 'Einladung annehmen' : 'E-Mail-Link bestätigen'}</h1>
      </div>
      {valid ? (
        <div className="form-panel">
          <p className="mb-4">Bestätige den Link, um anschließend ein Passwort zu setzen.</p>
          <ActionForm action={confirmEmailLink} submit="Link bestätigen">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={type} />
          </ActionForm>
        </div>
      ) : <p className="notice notice-error" role="alert">Dieser Link ist ungültig oder die Anmeldung ist noch nicht eingerichtet.</p>}
      <Link href="/passwort/vergessen" className="text-link">Neuen Passwort-Link anfordern</Link>
    </div>
  )
}
