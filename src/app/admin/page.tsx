import { euro } from '@/lib/budget-fields'
import { formatMinutes } from '@/lib/helper-fields'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, BookOpen, Inbox, Settings, UsersRound } from 'lucide-react'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Projektverwaltung' }

export default async function AdminOverview({ searchParams }: {
  searchParams: Promise<{ status?: string }>
}) {
  const { client, projectId } = await requireProjectAdmin()
  const { status } = await searchParams
  const [{ data, error }, { count }, { data: bytes }, { data: work }, { data: budget }] = await Promise.all([
    client.from('project_public_settings').select('name, is_published').eq('project_id', projectId).maybeSingle(),
    client.from('visitor_contributions').select('id', { head: true, count: 'exact' }).eq('project_id', projectId).eq('status', 'pending'),
    client.rpc('project_media_usage', { p_project_id: projectId }),
    client.rpc('admin_helper_totals', { p_project: projectId }).maybeSingle(),
    client.rpc('admin_budget_totals', { p_project: projectId }).maybeSingle(),
  ])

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
          <span className="tile-icon"><UsersRound size={20} aria-hidden /></span>
          <h2>Arbeitszeiten</h2>
          {work && <p>{formatMinutes(work.minutes)} von {work.helper_count} beteiligten Personen</p>}
          <Link href="/admin/helfer" className="text-link">Helfer und Arbeitszeiten <ArrowRight size={16} aria-hidden /></Link>
        </div>
        <div className="form-panel section-stack">
          <span className="tile-icon"><Inbox size={20} aria-hidden /></span>
          <h2>Medieneingang</h2>
          {count !== null && <p>{count === 1 ? '1 ungeprüfter Beitrag' : `${count} ungeprüfte Beiträge`}</p>}
          <Link href="/admin/medieneingang" className="text-link">Beiträge prüfen <ArrowRight size={16} aria-hidden /></Link>
        </div>
        <div className="form-panel section-stack">
          <span className="tile-icon"><BookOpen size={20} aria-hidden /></span>
          <h2>Bautage und Medien</h2>
          {bytes !== null && <p>{new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(bytes / 1048576)} MiB für Fotos</p>}
          <Link href="/admin/bautagebuch" className="text-link">Bautage verwalten <ArrowRight size={16} aria-hidden /></Link>
          <Link href="/admin/medien" className="text-link">Medien verwalten <ArrowRight size={16} aria-hidden /></Link>
        </div>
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
        <div className="form-panel section-stack">
          <h2>Budget</h2>
          {budget && <p>Bezahlt {euro(budget.paid)} · Offen {euro(budget.outstanding)} · Prognose {euro(budget.forecast)}</p>}
          <Link href="/admin/budget" className="text-link">Baukosten verwalten <ArrowRight size={16} aria-hidden /></Link>
        </div>
      </div>
    </div>
  )
}
