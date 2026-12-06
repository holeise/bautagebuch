import 'server-only'
import sharp from 'sharp'
import { defectStates, priorities, type Defect } from './defect-fields'
import { collectRows, textPdf, type PdfSection } from './export-files'
import { formatDate } from './format'
import { previewsBucket } from './media-fields'
import { inkColors, parseAnnotations, type Annotation } from './photo-annotations'
import type { requireProjectAdmin } from './project'

function overlay(marks: Annotation[], width: number, height: number) {
  function escape(value: string) {
    return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  }

  const elements = marks.map((mark) => {
    const color = inkColors[mark.ink]
    const first = mark.points[0]
    const last = mark.points.at(-1)!
    if (mark.kind === 'text') {
      return `<text x="${first.x}" y="${first.y}" font-family="sans-serif" fill="${color}" font-size="42" font-weight="700">${escape(mark.text)}</text>`
    }
    if (mark.kind === 'arrow') {
      const angle = Math.atan2(last.y - first.y, last.x - first.x)
      const left = [last.x - 42 * Math.cos(angle - 0.48), last.y - 42 * Math.sin(angle - 0.48)]
      const right = [last.x - 42 * Math.cos(angle + 0.48), last.y - 42 * Math.sin(angle + 0.48)]
      return `<path d="M${first.x} ${first.y} L${last.x} ${last.y} M${left.join(' ')} L${last.x} ${last.y} L${right.join(' ')}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" />`
    }
    return `<polyline points="${mark.points.map(({ x, y }) => `${x},${y}`).join(' ')}" fill="none" stroke="${color}"
      stroke-width="${mark.kind === 'highlight' ? 45 : 12}" opacity="${mark.kind === 'highlight' ? 0.55 : 1}" stroke-linecap="round" stroke-linejoin="round" />`
  })
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1000 1000" preserveAspectRatio="none">${elements.join('')}</svg>`)
}

export async function makeDefectPdf({ client, projectId }: Awaited<ReturnType<typeof requireProjectAdmin>>, rows: Defect[], id: string | null) {
  const links = await collectRows((from, to) => {
    let query = client.from('defect_photos').select('defect_id, photo_id, stage').eq('project_id', projectId)
    if (id) query = query.eq('defect_id', id)
    return query.order('defect_id').order('photo_id').range(from, to)
  })
  if (!links) throw new Error('Missing defect photos')

  const history = await collectRows((from, to) => {
    let query = client.from('defect_history').select('defect_id, state, priority, created_at').eq('project_id', projectId)
    if (id) query = query.eq('defect_id', id)
    return query.order('created_at').order('id').range(from, to)
  })
  if (!history) throw new Error('Missing defect history')
  const localDate = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })
  const sections: PdfSection[] = []
  for (const row of rows) {
    const section: PdfSection = {
      title: row.title,
      lines: [
        [defectStates[row.state], priorities[row.priority], row.trade].filter(Boolean).join(' · '),
        [`Erfasst am ${formatDate(row.reported_date)}`, row.due_date && `Frist ${formatDate(row.due_date)}`,
          row.closed_date && `Abschluss ${formatDate(row.closed_date)}`].filter(Boolean).join(' · '),
        ...row.description.split('\n'),
        ...history.filter((entry) => entry.defect_id === row.id)
          .map((entry) => `${localDate.format(new Date(entry.created_at))} · ${defectStates[entry.state]} · ${priorities[entry.priority]}`),
      ],
      images: [],
    }
    const attached = links.filter((link) => link.defect_id === row.id)
      .sort((left, right) => left.stage === right.stage ? 0 : left.stage === 'before' ? -1 : 1)
    for (const link of attached) {
      const { data: media } = await client.from('project_media').select('id, caption, status, original_mime, annotations')
        .eq('project_id', projectId).eq('id', link.photo_id).maybeSingle()
      if (!media || media.status !== 'ready' || media.original_mime.startsWith('video/')) {
        section.lines.push('Eine zugeordnete Datei hat keine verfügbare Bildvorschau.')
        continue
      }
      const { data: preview } = await client.storage.from(previewsBucket).download(`${projectId}/${media.id}/preview.webp`)
      if (!preview) throw new Error('Missing defect preview')
      const scaled = await sharp(Buffer.from(await preview.arrayBuffer()), { limitInputPixels: 3_240_000 })
        .resize(1000, 800, { fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true })
      const { width, height } = scaled.info
      const marks = parseAnnotations(media.annotations) ?? []
      const image = sharp(scaled.data)
      if (marks.length) image.composite([{ input: overlay(marks, width, height) }])
      const jpeg = await image.jpeg({ quality: 80 }).toBuffer()
      section.images!.push({ label: (link.stage === 'before' ? 'Vorher' : 'Nachher') + (media.caption ? ' · ' + media.caption : ''),
        jpeg, width, height })
    }
    sections.push(section)
  }
  return textPdf(id ? 'Casa del Holei · Mangel' : 'Casa del Holei · Mängelliste', sections)
}
