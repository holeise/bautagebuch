'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const pages = [
  { href: '/admin/budget', label: 'Budget' },
  { href: '/admin/kontakte', label: 'Kontakte' },
  { href: '/admin/helfer', label: 'Helfer' },
  { href: '/admin/medieneingang', label: 'Medieneingang' },
  { href: '/admin/medien', label: 'Medien' },
  { href: '/admin/bautagebuch', label: 'Bautagebuch' },
  { href: '/admin/teilen', label: 'Teilen & Einladen' },
  { href: '/admin', label: 'Übersicht' },
  { href: '/admin/nutzer', label: 'Nutzerverwaltung' },
  { href: '/admin/einstellungen', label: 'Einstellungen' },
]

const planned = [
  'Budget',
  'Besprechungen', 'Mängel', 'Bauzeitenplan', 'Export',
]

export function AdminNavigation() {
  const pathname = usePathname()

  return (
    <nav aria-label="Projektverwaltung">
      <ul className="admin-nav">
        {pages.map(({ href, label }) => (
          <li key={href}><Link href={href} aria-current={pathname === href ? 'page' : undefined}>{label}</Link></li>
        ))}
      </ul>
      <details className="planned-modules" open>
        <summary>Geplante Module</summary>
        <ul>{planned.map((label) => <li key={label}>{label}</li>)}</ul>
      </details>
    </nav>
  )
}
