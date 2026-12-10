import { contactAddress, contactFields, emailHref, phoneHref, webHref, type Contact, type ContactFields } from '@/lib/contact-fields'

const directLinks: Partial<Record<keyof ContactFields, (value: string) => string | null>> = {
  phone: phoneHref, mobile: phoneHref, email: emailHref, website: webHref,
}

export function ContactDetails({ contact }: { contact: Contact }) {
  const values = (Object.keys(contactFields) as (keyof ContactFields)[])
    .filter((key) => key !== 'company' && key !== 'notes' && contact[key]?.trim())
  return <>
    {values.length > 0 && <dl className="contact-fields">
      {values.map((key) => {
        const href = directLinks[key]?.(contact[key])
        return <div key={key} className="min-w-0">
          <dt className="text-sm font-semibold text-muted">{contactFields[key].label}</dt>
          <dd className="whitespace-pre-wrap break-words">
            {href ? <a className="relative z-10 text-link break-all" href={href}
              target={key === 'website' ? '_blank' : undefined} rel={key === 'website' ? 'noreferrer' : undefined}>{contact[key]}</a> : contact[key]}
          </dd>
        </div>
      })}
    </dl>}
    {contact.notes?.trim() && <div className="contact-remarks">
      <h3>Allgemeine Bemerkungen</h3>
      <p className="whitespace-pre-wrap break-words">{contact.notes}</p>
    </div>}
  </>
}

export function ContactActions({ contact }: { contact: Contact }) {
  const address = contactAddress(contact)
  const links = [
    { href: phoneHref(contact.phone), label: 'Festnetz anrufen' },
    { href: phoneHref(contact.mobile), label: 'Mobil anrufen' },
    { href: emailHref(contact.email), label: 'E-Mail schreiben' },
    { href: webHref(contact.website), label: 'Website öffnen', external: true },
    { href: address ? 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(address) : null,
      label: 'Adresse auf der Karte öffnen', external: true },
  ]
  return <div className="flex flex-wrap gap-2">
    {links.map(({ href, label, external }) => href && <a key={label} href={href} className="button button-secondary"
      target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>{label}</a>)}
  </div>
}
