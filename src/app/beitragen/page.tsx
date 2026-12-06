import Link from 'next/link'
import { AccessRequired } from '@/components/access-required'
import { getVisitor } from '@/lib/visitor'

export default async function Contribute() {
  const visitor = await getVisitor()
  if (!visitor) return <AccessRequired />
  return <section className="form-panel section-stack">
    <h1>Fotos &amp; Erlebnisse beitragen</h1>
    <p>Deine Einladung ist gültig. Beiträge können in diesem Entwicklungsstand noch nicht eingereicht werden.</p>
    <Link href="/datenschutz" className="text-link">Datenschutz</Link>
  </section>
}
