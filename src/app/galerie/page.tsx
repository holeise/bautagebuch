import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, Images } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'

export const metadata: Metadata = { title: 'Galerie' }

export default function Gallery() {
  return (
    <div className="page-stack">
      <div className="page-heading">
        <h1>Galerie</h1>
        <p>Hier finden freigegebene Fotos und Videos vom Hausbau ihren Platz.</p>
      </div>
      <EmptyState icon={Images} title="Noch keine Medien veröffentlicht" />
      <Link href="/" className="text-link"><ArrowLeft size={16} aria-hidden /> Zur Übersicht</Link>
    </div>
  )
}
