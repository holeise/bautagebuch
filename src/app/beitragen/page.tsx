import { randomUUID } from 'node:crypto'
import Link from 'next/link'
import { AccessRequired } from '@/components/access-required'
import { ContributionForm } from '@/components/contribution-form'
import { leaveVisitorSession, sendContribution } from '@/app/actions/contribution'
import { readDays } from '@/lib/journal'
import { getVisitor } from '@/lib/visitor'

export const maxDuration = 60

export default async function Contribute({ searchParams }: { searchParams: Promise<{ bautag?: string }> }) {
  const visitor = await getVisitor()
  if (!visitor) return <AccessRequired />
  const { bautag } = await searchParams
  const days = visitor.scope === 'upload' ? [] : (
    await readDays({ ...visitor, kind: 'visitor' }, { limit: visitor.scope === 'day' ? 1 : 100 })
  ).data ?? []

  const shared = visitor.scope === 'project' &&
    (await visitor.client.rpc('visitor_is_shared', { p_secret: visitor.secret })).data === true
  const batch = randomUUID()
  return <div className="page-stack">
    <div className="page-heading">
      <h1>{shared ? 'Beitrag hinzufügen' : 'Fotos & Erlebnisse beitragen'}</h1>
      <p>Teile Fotos, Videos und Erinnerungen zu einem Bautag oder Datum.</p>
    </div>
    <ContributionForm days={days} shared={shared} selected={days.find((day) => day.day_id === bautag)?.day_id ?? (shared ? days[0]?.day_id ?? '' : '')}
      batch={batch} action={sendContribution.bind(null, batch)} />
    <Link href="/datenschutz" className="text-link">Datenschutz</Link>
    <form action={leaveVisitorSession}><button className="button button-secondary" type="submit">Besuch beenden</button></form>
  </div>
}
