import Link from 'next/link'
import type { Metadata } from 'next'
import { ContactForm } from '@/components/contact-form'
import { emailHref, phoneHref } from '@/lib/contact-fields'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Kontakte' }

export default async function Contacts({ searchParams }: { searchParams: Promise<{ suche?: string; gewerk?: string; seite?: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const params = await searchParams
  const term = typeof params.suche === 'string' ? params.suche.trim().slice(0, 120) : ''
  const trade = typeof params.gewerk === 'string' ? params.gewerk.trim().slice(0, 120) : ''
  const page = typeof params.seite === 'string' && /^\d{1,5}$/.test(params.seite) ? Math.max(1, Number(params.seite)) : 1
  const offset = (page - 1) * 30
  let query = client.from('contacts').select('id, company, person, trade, phone, mobile, email').eq('project_id', projectId)
  if (term) query = query.ilike('search_text', '%' + term.replace(/[\\%_*]/g, '\\$&') + '%')
  if (trade) query = query.eq('trade', trade)
  const { data, error } = await query.order('company').order('id').range(offset, offset + 30)

  function link(page: number) {
    return '?' + new URLSearchParams({ suche: term, gewerk: trade, seite: String(page) })
  }

  return <div className="page-stack">
    <h1>Kontakte</h1>
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Neuen Kontakt anlegen</summary>
      <ContactForm />
    </details>
    <form method="get" className="form-panel section-stack">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">Kontakt suchen<input name="suche" defaultValue={term} maxLength={120} /></label>
        <label className="field">Gewerk<input name="gewerk" defaultValue={trade} maxLength={120} /></label>
      </div>
      <button className="button button-secondary" type="submit">Kontakte filtern</button>
    </form>
    {error && <p className="notice notice-error" role="alert">Die Kontakte konnten nicht geladen werden.</p>}
    {data?.length === 0 && <p>Für diesen Filter sind keine Kontakte vorhanden.</p>}
    <ul className="grid gap-3 sm:grid-cols-2">
      {data?.slice(0, 30).map((contact) => {
        const tel = phoneHref(contact.mobile) ?? phoneHref(contact.phone)
        const email = emailHref(contact.email)
        return <li key={contact.id} className="form-panel section-stack break-words">
          <h2><Link className="text-link" href={`/admin/kontakte/${contact.id}`}>{contact.company}</Link></h2>
          {(contact.person || contact.trade) && <p>{[contact.person, contact.trade].filter(Boolean).join(' · ')}</p>}
          <div className="flex flex-wrap gap-2">
            {tel && <a className="button button-secondary" href={tel} aria-label={`${contact.company} anrufen`}>Anrufen</a>}
            {email && <a className="button button-secondary" href={email} aria-label={`E-Mail an ${contact.company}`}>E-Mail</a>}
          </div>
        </li>
      })}
    </ul>
    <div className="flex flex-wrap gap-3">
      {page > 1 && <Link className="button button-secondary" href={link(page - 1)}>Vorherige Seite</Link>}
      {data && data.length > 30 && <Link className="button button-secondary" href={link(page + 1)}>Nächste Seite</Link>}
    </div>
  </div>
}
