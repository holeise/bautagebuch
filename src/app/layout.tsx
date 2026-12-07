import Link from 'next/link'
import { PwaRegistration } from '@/components/pwa-registration'
import type { Metadata, Viewport } from 'next'
import { RefreshRestoredPage } from '@/components/refresh-restored-page'
import { getReadingAccess, getVisitor } from '@/lib/visitor'
import { SiteHeader, type NavigationRole } from '@/components/site-header'
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/500.css'
import '@fontsource/dm-sans/600.css'
import '@fontsource/dm-sans/700.css'
import '@fontsource/dm-serif-display/400.css'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Casa del Holei', template: '%s · Casa del Holei' },
  manifest: '/manifest.webmanifest',
  icons: { apple: '/icons/hausbau-180.png', icon: '/icons/hausbau-192.png' },
  appleWebApp: { capable: true, title: 'Casa del Holei', statusBarStyle: 'default' },
  robots: { index: false, follow: false },
  description: 'Unser Zuhause. Unsere Geschichte. Das private Bautagebuch von Casa del Holei.',
}

export const viewport: Viewport = { viewportFit: 'cover', themeColor: '#fbf7f0' }

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const access = await getReadingAccess()
  const guest = access ? null : await getVisitor()
  const role: NavigationRole = access?.kind ?? (guest?.scope === 'day' || guest?.scope === 'upload' ? guest.scope : 'none')
  const showGallery = role === 'visitor' || role === 'day' || (access?.kind === 'public' && access.visibility.show_gallery)
  return (
    <html lang="de">
      <body data-nav={role}>
        <a className="skip-link" href="#inhalt">Zum Inhalt springen</a>
        <RefreshRestoredPage />
        <PwaRegistration />
        <SiteHeader role={role} showGallery={showGallery} />
        <main id="inhalt" className="site-shell main-content" tabIndex={-1}>{children}</main>
        <footer className="site-shell site-footer">
          <span>Casa del Holei</span>
          <span>Unser Zuhause. Unsere Geschichte.</span>
          <Link className="text-link" href="/installieren">App installieren</Link>
          <Link className="text-link" href={role === 'admin' ? '/admin' : '/login'} prefetch={false}>
            {role === 'admin' ? 'Verwaltung' : 'Admin-Anmeldung'}
          </Link>
        </footer>
      </body>
    </html>
  )
}
