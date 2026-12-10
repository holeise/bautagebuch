import 'server-only'
import { jsPDF } from 'jspdf'
import sharp from 'sharp'
import { formatDate } from './format'
import { isProjectVideo, previewsBucket } from './media-fields'
import { guestPreviews, pathForGuestAsset } from './guest-media-fields'
import type { getProjectAdmin } from './project'
import type { ProjectArchive } from './project-export'

type Admin = Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>

export async function makeBookPdf({ client, projectId }: Admin, data: ProjectArchive, id?: string) {
  const days = id ? data.days.filter((day) => day.id === id) : data.days
  if (id && !days.length) return null
  const doc = new jsPDF()
  const tocPages = id ? 0 : Math.max(1, Math.ceil(days.length / 28))
  for (let index = 1; index < tocPages; index++) doc.addPage()
  const contents: { label: string; page: number }[] = []
  const byContribution = new Map((data.records.get('visitor_contributions') ?? []).map((row) => [row.id, row]))
  let y = 24
  function page() { doc.addPage(); y = 24 }
  function text(value: string, size = 10) {
    if (!value) return
    doc.setFontSize(size)
    for (const line of doc.splitTextToSize(value, 174) as string[]) {
      if (y > 274) page()
      doc.text(line, 18, y)
      y += size >= 15 ? 8 : 5
    }
    y += 3
  }
  async function photo(bucket: string, key: string, caption: string) {
    const { data: file, error } = await client.storage.from(bucket).download(key)
    if (error || !file) throw new Error('Buchfoto nicht verfügbar')
    const resized = await sharp(Buffer.from(await file.arrayBuffer())).resize(960, 720, { fit: 'inside' }).jpeg({ quality: 78 })
      .toBuffer({ resolveWithObject: true })
    const ratio = resized.info.width / resized.info.height
    const width = Math.min(174, 105 * ratio)
    const height = width / ratio
    if (y + height > 266) page()
    doc.addImage(resized.data, 'JPEG', 18, y, width, height)
    y += height + 5
    text(caption, 9)
  }

  for (const day of days) {
    if (tocPages || contents.length) page()
    contents.push({ label: `${formatDate(day.day_date)} · ${day.title}`, page: doc.getNumberOfPages() })
    text(day.title, 19)
    text(`${formatDate(day.day_date)} · ${data.publishedIds.has(day.id) ? 'Veröffentlicht' : 'Entwurf'}`)
    text([day.phase, day.trade, day.weather].filter(Boolean).join(' · '))
    text(day.summary)
    for (const block of day.blocks) text(block.text, block.kind === 'heading' ? 15 : 10)
    if (day.work_done) { text('Ausgeführte Arbeiten', 15); text(day.work_done) }
    if (day.moments) { text('Besondere Erlebnisse', 15); text(day.moments) }
    const photos = data.photos.filter((item) => item.day_id === day.id && item.preview_bytes && !isProjectVideo(item.original_mime))
    if (photos.length) text('Fotos zum Bautag', 15)
    for (const item of photos) await photo(previewsBucket, `${projectId}/${item.id}/preview.webp`, item.caption)
    for (const item of data.guests) {
      if (item.preview_mime === 'image/webp' && byContribution.get(item.contribution_id)?.day_id === day.id) {
        await photo(guestPreviews, pathForGuestAsset(projectId, item.id, 'preview'), 'Besucherfoto')
      }
    }
  }

  for (let index = 0; index < tocPages; index++) {
    doc.setPage(index + 1)
    doc.setFontSize(19)
    doc.text(index === 0 ? `${data.name} · Baubuch` : 'Inhaltsverzeichnis', 18, 24)
    doc.setFontSize(10)
    if (!days.length) doc.text('Es sind noch keine Bautage erfasst.', 18, 40)
    contents.slice(index * 28, (index + 1) * 28).forEach(({ label, page }, position) => {
      doc.text(label.slice(0, 76), 18, 39 + position * 8)
      doc.text(String(page), 192, 39 + position * 8, { align: 'right' })
      doc.link(18, 34 + position * 8, 174, 8, { pageNumber: page })
    })
  }
  for (let index = 1; index <= doc.getNumberOfPages(); index++) {
    doc.setPage(index)
    doc.setFontSize(9)
    doc.text(String(index), 192, 286, { align: 'right' })
  }
  return doc.output('arraybuffer')
}
