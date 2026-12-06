import type { Metadata } from 'next'
import { LogOut } from 'lucide-react'
import { logout } from '@/app/actions/auth'
import { AdminNavigation } from '@/components/admin-navigation'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireProjectAdmin()

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar panel">
        <AdminNavigation />
        <form action={logout}>
          <button type="submit" className="button button-secondary"><LogOut size={16} aria-hidden /> Abmelden</button>
        </form>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
