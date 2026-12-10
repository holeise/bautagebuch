'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BookOpen, Camera, House, Images, LayoutGrid, Plus, UserRound } from 'lucide-react'

export type NavigationRole = 'admin' | 'visitor' | 'day' | 'upload' | 'public' | 'none'

export function SiteHeader({ role, showGallery }: { role: NavigationRole; showGallery: boolean }) {
  const pathname = usePathname()
  const header = useRef<HTMLElement>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const resize = () => {
      const editable = document.activeElement?.matches('input:not([type=file]), textarea, [contenteditable=true]')
      const keyboard = editable && viewport.scale === 1 && window.innerHeight - viewport.height > 150
      if (header.current) header.current.dataset.keyboard = keyboard ? 'true' : 'false'
    }
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [])
  const isAdmin = role === 'admin'
  const accountHref = isAdmin ? '/admin' : '/login'
  const items = isAdmin ? [
    { href: '/', label: 'Start', icon: House },
    { href: '/admin/bautagebuch', label: 'Bautage', icon: BookOpen },
    { href: '/admin/bautagebuch/neu', label: 'Neuer Bautag', icon: Plus, accent: true },
    { href: '/admin/medien', label: 'Medien', icon: Images },
    { href: '/admin', label: 'Verwaltung', icon: LayoutGrid },
  ] : [
    ...(role === 'upload' ? [] : [{ href: '/', label: 'Start', icon: House }]),
    ...(role !== 'upload' && role !== 'none' ? [{ href: '/bautagebuch', label: 'Bautage', icon: BookOpen }] : []),
    ...(role === 'visitor' || role === 'day' || role === 'upload'
      ? [{ href: '/beitragen', label: 'Beitrag hinzufügen', icon: Camera, accent: true }] : []),
    ...(showGallery ? [{ href: '/galerie', label: 'Galerie', icon: Images }] : []),
  ]
  function isCurrent(href: string) {
    if (href === pathname) return true
    if (href === '/' || href === '/admin') return false
    return pathname.startsWith(href + '/') && pathname !== '/admin/bautagebuch/neu'
  }

  return <header className="site-header" ref={header}>
    <div className="site-shell header-inner">
      <Link href="/" className="brand" prefetch={false}>
        <span className="brand-mark"><House size={22} strokeWidth={1.7} aria-hidden /></span>
        Casa del Holei
      </Link>
      {role !== 'none' && <nav className="primary-nav casa-primary-nav" aria-label="Hauptnavigation">
        <div className="nav-links">
          {items.map(({ href, label }) => <Link key={href} href={href} prefetch={false}
            aria-current={isCurrent(href) ? 'page' : undefined}>{label}</Link>)}
        </div>
      </nav>}
      <Link href={accountHref} prefetch={false} className={`button button-secondary header-account${isAdmin ? ' header-account-admin' : ''}`}
        aria-label={isAdmin ? 'Verwaltung' : 'Als Admin anmelden'} aria-current={pathname === accountHref ? 'page' : undefined}>
        {isAdmin ? <LayoutGrid size={18} aria-hidden /> : <UserRound size={18} aria-hidden />}
        <span>{isAdmin ? 'Verwaltung' : 'Anmelden'}</span>
      </Link>
    </div>
    {role !== 'none' && <nav className="bottom-nav" aria-label="Mobile Hauptnavigation">
      {items.map(({ href, label, icon: Icon, ...item }) => <Link key={href} href={href} prefetch={false}
        aria-current={isCurrent(href) ? 'page' : undefined} data-accent={'accent' in item && item.accent ? 'true' : undefined}>
        <Icon size={20} aria-hidden /><span>{label}</span>
      </Link>)}
    </nav>}
  </header>
}
