import { formatDate } from '@/lib/format'
import { euro } from '@/lib/budget-fields'
import { formatMinutes } from '@/lib/helper-fields'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, BookOpen, Images, Inbox, Link2, Plus, Settings, UsersRound } from 'lucide-react'
import { AdminNavigation } from '@/components/admin-navigation'
import { logout } from '@/app/actions/auth'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Projektverwaltung' }

export default async function AdminOverview({ searchParams }: {
  searchParams: Promise<{ status?: string }>
}) {
  const { client, projectId } = await requireProjectAdmin()
  const { status } = await searchParams
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  const [{ data, error }, { count }, { data: bytes }, { data: work }, { data: budget }, { count: overdue }, { count: openTasks }, { data: upcoming }] = await Promise.all([
    client.from('project_public_settings').select('name, is_published').eq('project_id', projectId).maybeSingle(),
    client.from('visitor_contributions').select('id', { head: true, count: 'exact' }).eq('project_id', projectId).eq('status', 'pending'),
    client.rpc('project_media_usage', { p_project_id: projectId }),
    client.rpc('admin_helper_totals', { p_project: projectId }).maybeSingle(),
    client.rpc('admin_budget_totals', { p_project: projectId }).maybeSingle(),
    client.from('defects').select('id', { head: true, count: 'exact' }).eq('project_id', projectId).lt('due_date', today).not('state', 'in', '(fixed,accepted)'),
    client.from('project_tasks').select('id', { head: true, count: 'exact' }).eq('project_id', projectId).neq('state', 'done'),
    client.from('project_tasks').select('id, title, start_date').eq('project_id', projectId).gte('start_date', today)
      .neq('state', 'done').order('start_date').order('id').limit(4),
  ])

  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>Projektverwaltung</h1>
        <p>{data?.name ?? 'Casa del Holei'}</p>
      </div>
      {status === 'password-saved' && <p className="notice" role="status">Dein Passwort wurde gespeichert.</p>}
      {error && <p className="notice notice-error" role="alert">Die Projekteinstellungen konnten nicht geladen werden.</p>}
      <div className="admin-quick-links">
        {[
          { href: '/admin/bautagebuch/neu', icon: Plus, label: 'Neuer Bautag' },
          { href: '/admin/bautagebuch', icon: BookOpen, label: 'Bautage verwalten' },
          { href: '/admin/medien', icon: Images, label: 'Fotos und Videos' },
          { href: '/admin/medieneingang', icon: Inbox, label: 'Besucherbeiträge', count },
          { href: '/admin/teilen', icon: Link2, label: 'Teilen & Einladen' },
        ].map(({ href, icon: Icon, label, count: badge }) => <Link key={href} href={href} prefetch={false} className="panel admin-quick-link">
          <Icon size={22} aria-hidden /> {label} {typeof badge === 'number' && badge > 0 && <span className="pending-count" aria-label={`${badge} ungeprüft`}>{badge}</span>}
        </Link>)}
      </div>
      <AdminNavigation mobile />
      <form className="mobile-admin-modules" action={logout}><button className="button button-secondary">Abmelden</button></form>
      <details className="form-panel section-stack">
        <summary>Bauverwaltung im Überblick</summary>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="form-panel section-stack">
          <h2>Termine und Aufgaben</h2>
          {openTasks !== null && <p>{openTasks === 1 ? '1 offene Aufgabe' : `${openTasks} offene Aufgaben`}</p>}
          {Boolean(upcoming?.length) && <ul className="section-stack">{upcoming?.map((row) => <li key={row.id}>
            <Link href={`/admin/bauzeitenplan/${row.id}`} className="text-link">{formatDate(row.start_date)} · {row.title}</Link>
          </li>)}</ul>}
          <Link href="/admin/bauzeitenplan" className="text-link">Zum Bauzeitenplan</Link>
        </div>
        <div className="form-panel section-stack">
          <h2>Mängel</h2>
          {overdue !== null && <p>{overdue === 1 ? '1 überfälliger Mangel' : `${overdue} überfällige Mängel`}</p>}
          <Link href="/admin/maengel?faellig=on" className="text-link">Überfällige Mängel prüfen</Link>
        </div>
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
          {bytes !== null && <p>{new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(bytes / 1048576)} MiB registrierte Medien und Dokumente</p>}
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
      </details>
    </div>
  )
}
