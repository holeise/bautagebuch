import Link from 'next/link'
import { LockKeyhole } from 'lucide-react'

export function AccessRequired() {
  return <section className="form-panel section-stack">
    <span className="tile-icon"><LockKeyhole size={22} aria-hidden /></span>
    <h1>Privates Bautagebuch</h1>
    <p>Öffne deinen persönlichen Einladungslink, um das Bautagebuch anzusehen.</p>
    <Link href="/admin" className="text-link">Zum Adminbereich</Link>
  </section>
}
