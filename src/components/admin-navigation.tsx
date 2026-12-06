'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const groups = [
  { title: 'Bautagebuch', pages: [
    { href: '/admin/bautagebuch', label: 'Bautagebuch' },
    { href: '/admin/medien', label: 'Medien' },
    { href: '/admin/medieneingang', label: 'Medieneingang' },
    { href: '/admin/teilen', label: 'Teilen & Einladen' },
    { href: '/admin/veroeffentlichung', label: 'Online-Veröffentlichung' },
  ] },
  { title: 'Bauverwaltung', pages: [
    { href: '/admin/bauzeitenplan', label: 'Bauzeitenplan' },
    { href: '/admin/maengel', label: 'Mängel' },
    { href: '/admin/besprechungen', label: 'Besprechungen' },
    { href: '/admin/budget', label: 'Budget' },
    { href: '/admin/kontakte', label: 'Kontakte' },
    { href: '/admin/helfer', label: 'Helfer' },
  ] },
  { title: 'Projekt', pages: [
    { href: '/admin/export', label: 'Export und Backup' },
    { href: '/admin/icloud', label: 'iCloud & Speicher' },
    { href: '/admin/assistent', label: 'KI-Assistent' },
    { href: '/admin/nutzer', label: 'Nutzerverwaltung' },
    { href: '/admin/einstellungen', label: 'Einstellungen' },
  ] },
]

export function AdminNavigation() {
  const pathname = usePathname()
  return <nav className="section-stack" aria-label="Projektverwaltung">
    <ul className="admin-nav"><li><Link href="/admin" aria-current={pathname === '/admin' ? 'page' : undefined}>Übersicht</Link></li></ul>
    {groups.map(({ title, pages }) => <div key={title}>
      <p className="mb-1 text-sm font-bold text-muted">{title}</p>
      <ul className="admin-nav">
        {pages.map(({ href, label }) => <li key={href}>
          <Link href={href} aria-current={pathname === href || pathname.startsWith(href + '/') ? 'page' : undefined}>{label}</Link>
        </li>)}
      </ul>
    </div>)}
  </nav>
}
