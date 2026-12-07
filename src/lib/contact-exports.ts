import 'server-only'
import { jsPDF } from 'jspdf'
import writeXlsxFile from 'write-excel-file/node'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { contactAddress, contactFields, informationKinds, phoneHref, webHref, type Contact, type ContactFields, type ContactInformation } from './contact-fields'
import type { ContactAttachment } from './document-fields'
import type { ExportTable } from './export-files'
import { formatDate } from './format'

function lookup<Record extends { contact_id: string }>(rows: Record[]) {
  const values = new Map<string, Record[]>()
  for (const row of rows) {
    const group = values.get(row.contact_id) ?? []
    group.push(row)
    values.set(row.contact_id, group)
  }
  return values
}

function visibleFields(contact: Contact, compact: boolean) {
  const keys: (keyof ContactFields)[] = compact ? ['person', 'trade', 'category', 'phone', 'mobile', 'email', 'city']
    : (Object.keys(contactFields) as (keyof ContactFields)[]).filter((key) => key !== 'company')
  return keys.filter((key) => contact[key]).map((key) => `${contactFields[key].label}: ${contact[key]}`)
}

export function contactPdf(contacts: Contact[], notes: ContactInformation[], files: ContactAttachment[], compact: boolean) {
  const doc = new jsPDF({ format: 'a4', unit: 'mm' })
  const info = lookup(notes)
  const documents = lookup(files)
  let y = 35

  function header() {
    doc.setFillColor('#f2e7dc')
    doc.rect(0, 0, 210, 28, 'F')
    doc.setTextColor('#493e35')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(16)
    doc.text('Casa del Holei – Kontaktverzeichnis', 16, 13)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.text(`${compact ? 'Kompakte Kontaktliste' : 'Kontaktkarteikarten'} · ${formatDate(new Date().toISOString())}`, 16, 21)
    y = 37
  }
  function newPage() {
    doc.addPage()
    header()
  }
  function paragraph(value: string, size: number, bold = false) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    const step = size >= 14 ? 7 : 5
    for (const line of doc.splitTextToSize(value.replaceAll('\r\n', '\n'), 178) as string[]) {
      if (y + step > 278) {
        newPage()
        doc.setFont('helvetica', bold ? 'bold' : 'normal')
        doc.setFontSize(size)
      }
      doc.text(line, 16, y)
      y += step
    }
  }

  header()
  contacts.forEach((contact, index) => {
    if (!compact && index > 0) newPage()
    if (compact && y > 248) newPage()
    paragraph(contact.company, compact ? 12 : 17, true)
    const fields = visibleFields(contact, compact)
    if (compact) paragraph(fields.join(' · '), 10)
    else fields.forEach((line) => paragraph(line, 10))
    const entries = info.get(contact.id)
    if (entries?.length) {
      y += 3
      paragraph('Notizen & Informationen', 11, true)
      for (const entry of entries) {
        paragraph([formatDate(entry.entry_date), entry.kind && informationKinds[entry.kind], entry.title].filter(Boolean).join(' · '), 10, true)
        paragraph(entry.body, 10)
      }
    }
    const attachments = documents.get(contact.id)
    if (attachments?.length) paragraph('Anhänge: ' + attachments.map(({ original_name }) => original_name).join(' · '), 10)
    if (compact && y < 277) {
      doc.setDrawColor('#d9c3ac')
      doc.line(16, y, 194, y)
      y += 6
    }
  })
  const count = doc.getNumberOfPages()
  for (let page = 1; page <= count; page++) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor('#493e35')
    doc.setFontSize(9)
    doc.text(`Seite ${page} / ${count}`, 194, 287, { align: 'right' })
  }
  return doc.output('arraybuffer')
}

export async function contactXlsx(contacts: Contact[], notes: ContactInformation[], files: ContactAttachment[], includeNotes: boolean) {
  const keys = Object.keys(contactFields) as (keyof ContactFields)[]
  const lookup = new Map(contacts.map((contact) => [contact.id, contact.company]))
  const sheets: (ExportTable & { widths: number[] })[] = [{
    name: 'Kontakte', headers: keys.map((key) => contactFields[key].label),
    rows: contacts.map((contact) => keys.map((key) => contact[key])), widths: keys.map((key) =>
      ['address', 'notes'].includes(key) ? 46 : ['email', 'website', 'company', 'street'].includes(key) ? 33 : 22),
  }]
  if (includeNotes) sheets.push({
    name: 'Notizen und Informationen', headers: ['Firma', 'Datum', 'Informationsart', 'Titel', 'Freitext'],
    rows: notes.map((row) => [lookup.get(row.contact_id) ?? '', row.entry_date, row.kind ? informationKinds[row.kind] : '', row.title, row.body]),
    widths: [30, 14, 21, 28, 62],
  })
  if (files.length) sheets.push({
    name: 'Anhänge', headers: ['Firma', 'Dateiname', 'Typ', 'Bytes', 'Zugeordnet am'],
    rows: files.map((row) => [lookup.get(row.contact_id) ?? '', row.original_name, row.mime, row.bytes, formatDate(row.created_at)]),
    widths: [30, 42, 24, 15, 16],
  })
  const buffer = await writeXlsxFile(sheets.map((sheet) => ({
    sheet: sheet.name, columns: sheet.widths.map((width) => ({ width })),
    data: [sheet.headers.map((value) => ({ value, fontWeight: 'bold' as const })), ...sheet.rows],
  }))).toBuffer()

  // The installed writer does not yet emit autoFilter. Add the standard worksheet
  // element to its existing XLSX package without changing cell types or styles.
  const entries = unzipSync(new Uint8Array(buffer))
  sheets.forEach(({ headers, rows }, index) => {
    const name = `xl/worksheets/sheet${index + 1}.xml`
    const letter = String.fromCharCode(64 + headers.length)
    const sheet = strFromU8(entries[name])
    if (!sheet.includes('</sheetData>')) throw new Error('Das Excel-Arbeitsblatt konnte nicht vorbereitet werden.')
    entries[name] = strToU8(sheet.replace('</sheetData>', `</sheetData><autoFilter ref="A1:${letter}${rows.length + 1}"/>`))
  })
  return new Uint8Array(zipSync(entries))
}

function escapeCard(value: string) {
  return value.replaceAll('\\', '\\\\').replace(/\r\n|\r|\n/g, '\\n').replaceAll(';', '\\;').replaceAll(',', '\\,')
}

function foldCard(line: string) {
  let result = ''
  let bytes = 0
  for (const char of line) {
    const width = Buffer.byteLength(char)
    if (bytes + width > 75) { result += '\r\n '; bytes = 1 }
    result += char
    bytes += width
  }
  return result
}

export function contactVCards(contacts: Contact[]) {
  return contacts.map((contact) => {
    const person = escapeCard(contact.person)
    const company = escapeCard(contact.company)
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + (person || company), `N:;${person || company};;;`, 'ORG:' + company]
    for (const [type, value] of [['WORK,VOICE', contact.phone], ['CELL', contact.mobile]]) {
      const tel = phoneHref(value)
      if (tel) lines.push(`TEL;TYPE=${type}:${tel.slice(4)}`)
    }
    if (contact.email) lines.push('EMAIL;TYPE=INTERNET,WORK:' + escapeCard(contact.email))
    if (contactAddress(contact)) {
      const street = escapeCard([contact.street, contact.address].filter(Boolean).join('\n'))
      lines.push(`ADR;TYPE=WORK:;;${street};${escapeCard(contact.city)};;${escapeCard(contact.postal_code)};`)
    }
    const url = webHref(contact.website)
    if (url) lines.push('URL:' + url)
    return [...lines, 'END:VCARD'].map(foldCard).join('\r\n')
  }).join('\r\n') + '\r\n'
}
