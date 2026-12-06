import type { Metadata } from 'next'
import { RefreshRestoredPage } from '@/components/refresh-restored-page'
import { SiteHeader } from '@/components/site-header'
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/500.css'
import '@fontsource/dm-sans/600.css'
import '@fontsource/dm-sans/700.css'
import '@fontsource/dm-serif-display/400.css'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Unser Hausbau', template: '%s · Unser Hausbau' },
  robots: { index: false, follow: false },
  description: 'Unser Zuhause. Unsere Geschichte. Das private Bautagebuch von Unser Hausbau.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de">
      <body>
        <a className="skip-link" href="#inhalt">Zum Inhalt springen</a>
        <RefreshRestoredPage />
        <SiteHeader />
        <main id="inhalt" className="site-shell main-content" tabIndex={-1}>{children}</main>
        <footer className="site-shell site-footer">
          <span>Unser Hausbau</span>
          <span>Unser Zuhause. Unsere Geschichte.</span>
        </footer>
      </body>
    </html>
  )
}
