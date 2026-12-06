'use client'

import { useId, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { House, LockKeyhole, Menu, X } from 'lucide-react'

const links = [
  { href: '/', label: 'Übersicht' },
  { href: '/bautagebuch', label: 'Bautagebuch' },
  { href: '/galerie', label: 'Galerie' },
]

export function SiteHeader() {
  const pathname = usePathname()
  const [openedOn, setOpenedOn] = useState<string | null>(null)
  const open = openedOn === pathname
  const menuId = useId()
  const toggle = useRef<HTMLButtonElement>(null)

  return (
    <header className="site-header" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        setOpenedOn(null)
        toggle.current?.focus()
      }
    }}>
      <div className="site-shell header-inner">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Require a fresh permission check. */}
        <a href="/" className="brand" onClick={() => setOpenedOn(null)}>
          <span className="brand-mark"><House size={22} strokeWidth={1.7} aria-hidden /></span>
          Unser Hausbau
        </a>
        <button ref={toggle} type="button" className="menu-toggle" aria-expanded={open}
          aria-controls={menuId} onClick={() => setOpenedOn(open ? null : pathname)}>
          {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
          <span>{open ? 'Schließen' : 'Menü'}</span>
        </button>
        <nav id={menuId} className="primary-nav" data-open={open} aria-label="Hauptnavigation">
          <div className="nav-links">
            {links.map(({ href, label }) => (
              <a key={href} href={href} aria-current={pathname === href ? 'page' : undefined}
                onClick={() => setOpenedOn(null)}>{label}</a>
            ))}
          </div>
          <Link className="admin-link" href="/admin" prefetch={false}
            onClick={() => setOpenedOn(null)} aria-current={pathname === '/login' ? 'page' : undefined}>
            <LockKeyhole size={15} aria-hidden /> Adminbereich
          </Link>
        </nav>
      </div>
    </header>
  )
}
