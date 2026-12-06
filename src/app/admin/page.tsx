import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Settings, UsersRound } from 'lucide-react'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Projektverwaltung' }

export default async function AdminOverview({ searchParams }: {
  searchParams: Promise<{ status?: string }>
}) {
  const { client, projectId } = await requireProjectAdmin()
  const { status } = await searchParams
  const { data, error } = await client.from('project_public_settings')
    .select('name, is_published').eq('project_id', projectId).maybeSingle()

  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>Projektverwaltung</h1>
        <p>{data?.name ?? 'Unser Hausbau'}</p>
      </div>
      {status === 'password-saved' && <p className="notice" role="status">Dein Passwort wurde gespeichert.</p>}
      {error || !data ? (
        <p className="notice notice-error" role="alert">Die Projekteinstellungen konnten nicht geladen werden.</p>
      ) : (
        <p className="notice">{data.is_published ? 'Die Projektdaten sind für eingeladene Besucher sichtbar.' : 'Die Projektdaten sind noch privat.'}</p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="form-panel section-stack">
          <span className="tile-icon"><Settings size={20} aria-hidden /></span>
          <h2>Einstellungen</h2>
          <Link href="/admin/einstellungen" className="text-link">Projektdaten bearbeiten <ArrowRight size={16} aria-hidden /></Link>
        </div>
        <div className="form-panel section-stack">
          <span className="tile-icon"><UsersRound size={20} aria-hidden /></span>
          <h2>Nutzerverwaltung</h2>
          <Link href="/admin/nutzer" className="text-link">Projektzugriff verwalten <ArrowRight size={16} aria-hidden /></Link>
        </div>
      </div>
    </div>
  )
}
