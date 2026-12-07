import Link from 'next/link'
import type { Metadata } from 'next'
import { ContactForm } from '@/components/contact-form'
import { ContactDetails } from '@/components/contact-details'
import { ContactExportForm } from '@/components/contact-export-form'
import { contactFacets, contactFilter, contactQuery, type ContactQuery } from '@/lib/contact-directory'
import { requireProjectAdmin } from '@/lib/project'

export const metadata: Metadata = { title: 'Kontakte' }

export default async function Contacts({ searchParams }: { searchParams: Promise<ContactQuery & { seite?: string }> }) {
  const access = await requireProjectAdmin()
  const params = await searchParams
  const filter = contactFilter(params)
  const page = typeof params.seite === 'string' && /^\d{1,5}$/.test(params.seite) ? Math.max(1, Number(params.seite)) : 1
  const size = 24
  const offset = (page - 1) * size
  const [{ data, error }, facets] = await Promise.all([
    contactQuery(access, filter).range(offset, offset + size), contactFacets(access),
  ])
  const options = [
    { name: 'gewerk', label: 'Gewerk', values: facets.trades },
    { name: 'kategorie', label: 'Kategorie', values: facets.categories },
    { name: 'firma', label: 'Firma', values: facets.companies },
    { name: 'person', label: 'Ansprechpartner', values: facets.people },
  ] as const
  function pageLink(value: number) {
    return '?' + new URLSearchParams({ ...filter, seite: String(value) }).toString()
  }

  return <div className="page-stack">
    <h1>Kontakte</h1>
    <details className="form-panel">
      <summary>Neuen Kontakt anlegen</summary>
      <ContactForm categories={facets.categories} />
    </details>
    <form method="get" className="form-panel section-stack">
      <label className="field">Kontakt suchen<input type="search" name="suche" defaultValue={filter.suche} maxLength={160} /></label>
      <details open={options.some(({ name }) => !!filter[name]) || filter.sort !== 'firma' ? true : undefined}>
        <summary>Filter und Sortierung</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          {options.map(({ name, label, values }) => <label key={name} className="field">{label}
            <select name={name} defaultValue={filter[name]}>
              <option value="">Alle</option>
              {filter[name] && !values.includes(filter[name]) && <option value={filter[name]}>{filter[name]}</option>}
              {values.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>)}
          <label className="field">Sortieren nach<select name="sort" defaultValue={filter.sort}>
            <option value="firma">Firmenname</option><option value="person">Ansprechpartner</option>
            <option value="gewerk">Gewerk</option><option value="aktuell">Zuletzt aktualisiert</option>
          </select></label>
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <button className="button button-secondary" type="submit">Kontakte filtern</button>
        {Object.entries(filter).some(([name, value]) => name === 'sort' ? value !== 'firma' : value.length > 0) && <Link href="/admin/kontakte" className="text-link">Zurücksetzen</Link>}
      </div>
    </form>
    <details className="form-panel">
      <summary>Kontakte exportieren</summary>
      <ContactExportForm filters={filter} />
    </details>
    {error && <p className="notice notice-error" role="alert">Die Kontakte konnten nicht geladen werden. Prüfe bei Bedarf das Kontakt-SQL-Upgrade.</p>}
    {data?.length === 0 && <p>Für diesen Filter sind keine Kontakte vorhanden.</p>}
    <ul className="contact-grid">
      {data?.slice(0, size).map((contact) => <li key={contact.id} className="contact-card form-panel section-stack">
        <h2><Link className="contact-card-link" prefetch={false} href={`/admin/kontakte/${contact.id}`}>{contact.company}</Link></h2>
        <ContactDetails contact={contact} />
        <label className="check-field relative z-10 w-fit">
          <input type="checkbox" form="contact-export" name="markiert" value={contact.id} aria-label={`${contact.company} für Export markieren`} />
          <span>Für Export markieren</span>
        </label>
      </li>)}
    </ul>
    <div className="flex flex-wrap gap-3">
      {page > 1 && <Link className="button button-secondary" href={pageLink(page - 1)}>Vorherige Seite</Link>}
      {data && data.length > size && <Link className="button button-secondary" href={pageLink(page + 1)}>Nächste Seite</Link>}
    </div>
  </div>
}
