import { randomUUID } from 'node:crypto'
import Link from 'next/link'
import { AccessRequired } from '@/components/access-required'
import { ContributionForm } from '@/components/contribution-form'
import { leaveVisitorSession, sendContribution } from '@/app/actions/contribution'
import { readDays } from '@/lib/journal'
import { getVisitor } from '@/lib/visitor'

export default async function Contribute({ searchParams }: { searchParams: Promise<{ bautag?: string }> }) {
  const visitor = await getVisitor()
  if (!visitor) return <AccessRequired />
  const { bautag } = await searchParams
  const days = visitor.scope === 'upload' ? [] : (
    await readDays({ ...visitor, kind: 'visitor' }, { limit: visitor.scope === 'day' ? 1 : 100 })
  ).data ?? []

  return <div className="page-stack">
    <div className="page-heading">
      <h1>Fotos &amp; Erlebnisse beitragen</h1>
      <p>Hier kannst du deine Erlebnisse als Text mit uns teilen.</p>
    </div>
    <ContributionForm days={days} selected={days.find((day) => day.day_id === bautag)?.day_id ?? ''}
      action={sendContribution.bind(null, randomUUID())} />
    <Link href="/datenschutz" className="text-link">Datenschutz</Link>
    <form action={leaveVisitorSession}><button className="button button-secondary" type="submit">Besuch beenden</button></form>
  </div>
}
