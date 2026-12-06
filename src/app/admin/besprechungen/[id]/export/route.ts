import sharp from 'sharp'
import { download, textPdf } from '@/lib/export-files'
import { documentBucket, documentPath } from '@/lib/document-fields'
import { formatDate } from '@/lib/format'
import { inkColors } from '@/lib/photo-annotations'
import { isUuid } from '@/lib/journal'
import { parseSketch } from '@/lib/meeting-fields'
import { requireProjectAdmin } from '@/lib/project'
import { taskStates } from '@/lib/schedule-fields'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) return new Response(null, { status: 404 })
  const [result, tasks] = await Promise.all([
    client.from('meetings').select('*').eq('project_id', projectId).eq('id', id).maybeSingle(),
    client.from('project_tasks').select('title, end_date, state').eq('project_id', projectId).eq('meeting_id', id).order('end_date'),
  ])
  if (result.error || tasks.error) return new Response('Das Protokoll konnte nicht geladen werden.', { status: 503 })
  if (!result.data) return new Response(null, { status: 404 })
  const meeting = result.data
  const lines = [
    formatDate(meeting.meeting_date) + (meeting.meeting_time ? ` · ${meeting.meeting_time.slice(0, 5)} Uhr` : ''),
    [meeting.company, meeting.trade].filter(Boolean).join(' · '),
    meeting.participants,
  ].filter(Boolean)
  const sections = [{ title: 'Termin und Beteiligte', lines }, { title: 'Notizen', lines: meeting.notes.split('\n') },
    { title: 'Aufgaben', lines: (tasks.data ?? []).map((task) => `${task.title} · ${formatDate(task.end_date)} · ${taskStates[task.state]}`) }]
  const sketch = parseSketch(meeting.sketch) ?? []
  let image: Buffer | undefined
  if (sketch.length || meeting.background_id) {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="750" viewBox="0 0 1000 1000" preserveAspectRatio="none">${sketch.map((line) =>
      `<polyline points="${line.points.map(({ x, y }) => `${x},${y}`).join(' ')}" fill="none" stroke="${inkColors[line.ink]}" stroke-width="${line.width}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`)
    const background = meeting.background_id
      ? await client.storage.from(documentBucket).download(documentPath(projectId, meeting.background_id))
      : null
    if (background?.error) return new Response('Der Planhintergrund konnte nicht geladen werden.', { status: 503 })
    const base = background?.data ? sharp(Buffer.from(await background.data.arrayBuffer())).resize(1000, 750, { fit: 'contain', background: '#ffffff' })
      : sharp({ create: { width: 1000, height: 750, channels: 3, background: '#ffffff' } })
    image = await base.composite([{ input: svg }]).png().toBuffer()
  }
  return download(textPdf(meeting.title, sections, image), 'application/pdf', 'hausbau-besprechungsprotokoll.pdf')
}
