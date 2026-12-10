import 'server-only'
import { jsPDF } from 'jspdf'
import writeXlsxFile from 'write-excel-file/node'

export type ExportValue = string | number
export type ExportTable = { name: string; headers: string[]; rows: ExportValue[][] }

export function download(body: BodyInit, contentType: string, filename: string) {
  return new Response(body, {
    headers: {
      'Content-Type': contentType, 'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    },
  })
}

export function tableCsv(table: ExportTable) {
  const csvValue = (value: ExportValue) => {
    let source = String(value)
    if (typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r]/.test(source)) source = "'" + source
    return '"' + source.replaceAll('"', '""') + '"'
  }
  return '\uFEFF' + [table.headers, ...table.rows].map((row) => row.map(csvValue).join(';')).join('\r\n')
}

export async function tableXlsx(tables: ExportTable[]) {
  const buffer = await writeXlsxFile(tables.map((table) => ({
    data: [table.headers.map((value) => ({ value, fontWeight: 'bold' as const })), ...table.rows],
    sheet: table.name,
  }))).toBuffer()
  return new Uint8Array(buffer)
}

export type PdfSection = { title: string; lines: string[]; images?: { label: string; jpeg: Uint8Array; width: number; height: number }[] }

export function textPdf(title: string, sections: PdfSection[], sketch?: Uint8Array, headingColor?: string) {
  const doc = new jsPDF()
  let y = 24
  function paragraph(text: string, size: number) {
    doc.setFontSize(size)
    if (headingColor) doc.setTextColor(size >= 14 ? headingColor : '#493e35')
    for (const line of doc.splitTextToSize(text, 174) as string[]) {
      if (y > 275) { doc.addPage(); y = 22 }
      doc.text(line, 18, y)
      y += size >= 14 ? 8 : 5
    }
  }
  paragraph(title, 19)
  for (const section of sections) {
    y += 6
    paragraph(section.title, 14)
    for (const line of section.lines) paragraph(line, 10)
    for (const picture of section.images ?? []) {
      const ratio = picture.width / picture.height
      const width = Math.min(174, 108 * ratio)
      const height = width / ratio
      if (y + height > 260) { doc.addPage(); y = 24 }
      paragraph(picture.label, 10)
      doc.addImage(picture.jpeg, 'JPEG', 18, y, width, height)
      y += height + 10
    }
  }
  if (sketch) {
    doc.addPage()
    y = 24
    paragraph('Skizze', 14)
    doc.addImage(sketch, 'PNG', 18, y + 4, 174, 130.5)
  }
  for (let page = 1; page <= doc.getNumberOfPages(); page += 1) {
    doc.setPage(page)
    doc.setFontSize(9)
    doc.text(String(page), 192, 286, { align: 'right' })
  }
  return doc.output('arraybuffer')
}

export async function collectRows<Row>(page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>) {
  const size = 1000
  const rows: Row[] = []
  for (let from = 0; ; from += size) {
    const result = await page(from, from + size - 1)
    if (result.error || !result.data) return null
    rows.push(...result.data)
    if (result.data.length < size) return rows
  }
}
