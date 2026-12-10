export const contactFields = {
  company: { label: 'Firma', limit: 160 },
  person: { label: 'Ansprechpartner', limit: 120 },
  trade: { label: 'Gewerk', limit: 120 },
  category: { label: 'Kategorie', limit: 120 },
  phone: { label: 'Telefonnummer', limit: 60 },
  mobile: { label: 'Mobilnummer', limit: 60 },
  email: { label: 'E-Mail', limit: 254 },
  street: { label: 'Straße und Hausnummer', limit: 180 },
  postal_code: { label: 'Postleitzahl', limit: 20 },
  city: { label: 'Ort', limit: 120 },
  address: { label: 'Weitere Anschrift', limit: 700 },
  website: { label: 'Website', limit: 2048 },
  notes: { label: 'Allgemeine Bemerkungen', limit: 4000 },
}

export type ContactFields = Record<keyof typeof contactFields, string>
export type Contact = ContactFields & { id: string; project_id: string; search_text: string; created_at: string; updated_at: string }

export function webHref(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch { return null }
}

export function emailHref(value: string) {
  return /^[\w.%+!-]+@[\w.-]+\.[a-z]{2,}$/i.test(value) ? `mailto:${encodeURIComponent(value).replace('%40', '@')}` : null
}

export function phoneHref(value: string) {
  const digits = value.replace(/[() /.\-]/g, '')
  return /^\+?\d{3,22}$/.test(digits) ? `tel:${digits}` : null
}

export const standardContactCategories = ['Handwerker', 'Lieferanten', 'Architekten und Planung', 'Behörden', 'Versorger', 'Finanzierung', 'Sonstige']

export const informationKinds = {
  '': 'Ohne Angabe', phone: 'Telefonat', email: 'E-Mail', meeting: 'Besprechung', agreement: 'Vereinbarung',
  offer: 'Angebot', delivery: 'Liefertermin', note: 'Allgemeine Notiz',
}

export type ContactInformationFields = { entry_date: string; kind: keyof typeof informationKinds; title: string; body: string }
export type ContactInformation = ContactInformationFields & { id: string; project_id: string; contact_id: string; created_at: string; updated_at: string }

export function contactAddress(contact: Pick<Contact, 'street' | 'postal_code' | 'city' | 'address'>) {
  return [contact.street, [contact.postal_code, contact.city].filter(Boolean).join(' '), contact.address].filter(Boolean).join('\n')
}
