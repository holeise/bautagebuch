'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const primary = [
  { href: '/admin/bautagebuch/neu', label: 'Neuer Bautag' },
  { href: '/admin/bautagebuch', label: 'Bautage verwalten' },
  { href: '/admin/medien', label: 'Fotos und Videos' },
  { href: '/admin/medieneingang', label: 'Besucherbeiträge' },
  { href: '/admin/teilen', label: 'Teilen & Einladen' },
]
const more = [
  { href: '/admin/helfer', label: 'Helfer und Arbeitszeiten' },
  { href: '/admin/budget', label: 'Budget' },
  { href: '/admin/kontakte', label: 'Kontakte' },
  { href: '/admin/besprechungen', label: 'Besprechungen' },
  { href: '/admin/bauzeitenplan', label: 'Bauzeitenplan' },
  { href: '/admin/maengel', label: 'Mängel' },
  { href: '/admin/assistent', label: 'KI-Assistent' },
  { href: '/admin/export', label: 'Export und Backup' },
  { href: '/admin/icloud', label: 'iCloud & Speicher' },
  { href: '/admin/veroeffentlichung', label: 'Online-Veröffentlichung' },
  { href: '/admin/nutzer', label: 'Nutzerverwaltung' },
  { href: '/admin/einstellungen', label: 'Einstellungen' },
]
export function AdminNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname()
  const active = (href: string) => pathname === href || (pathname.startsWith(href + '/') && pathname !== '/admin/bautagebuch/neu')
  function item({ href, label }: { href: string; label: string }) {
    return <li key={href}><Link href={href} prefetch={false} aria-current={active(href) ? 'page' : undefined}>{label}</Link></li>
  }
  return <nav className={mobile ? 'mobile-admin-modules' : 'section-stack'} aria-label={mobile ? 'Weitere Verwaltung mobil' : 'Projektverwaltung'}>
    {!mobile && <ul className="admin-nav">{primary.map(item)}</ul>}
    <details className="planned-modules" open={more.some(({ href }) => active(href)) || undefined}>
      <summary>Weitere Verwaltung</summary>
      <ul className="admin-nav">{more.map(item)}</ul>
    </details>
  </nav>
}
