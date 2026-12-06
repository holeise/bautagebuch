export const contactFields = {
  company: { label: 'Firma', limit: 160 },
  person: { label: 'Ansprechpartner', limit: 120 },
  trade: { label: 'Gewerk', limit: 120 },
  phone: { label: 'Telefonnummer', limit: 60 },
  mobile: { label: 'Mobilnummer', limit: 60 },
  email: { label: 'E-Mail', limit: 254 },
  address: { label: 'Anschrift', limit: 700 },
  website: { label: 'Website', limit: 2048 },
  notes: { label: 'Notizen', limit: 4000 },
}

export type ContactFields = Record<keyof typeof contactFields, string>
export type Contact = ContactFields & { id: string; project_id: string; search_text: string; created_at: string }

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
