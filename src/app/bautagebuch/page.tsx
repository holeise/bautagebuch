import { AccessRequired } from '@/components/access-required'
import { getReadingAccess } from '@/lib/visitor'
import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, BookOpen } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'

export const metadata: Metadata = { title: 'Bautagebuch' }

export default async function Diary() {
  if (!await getReadingAccess()) return <AccessRequired />
  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>Bautagebuch</h1>
        <p>Hier erscheinen die veröffentlichten Bautage in zeitlicher Reihenfolge.</p>
      </div>
      <EmptyState icon={BookOpen} title="Noch keine Bautage veröffentlicht" />
      <Link href="/" className="text-link"><ArrowLeft size={16} aria-hidden /> Zur Übersicht</Link>
    </div>
  )
}
