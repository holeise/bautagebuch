import type { Metadata } from 'next'
import { RedeemInvitation } from '@/components/redeem-invitation'

export const metadata: Metadata = { title: 'Einladung öffnen' }

export default function Invitation() {
  return <section className="form-panel section-stack">
    <h1>Einladung öffnen</h1>
    <RedeemInvitation />
  </section>
}
