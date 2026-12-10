import 'server-only'
import type { getProjectAdmin } from './project'
import { collectRows, type ExportTable } from './export-files'
import { formatDate } from './format'
import { documentBucket, documentPath } from './document-fields'
import { guestOriginals, guestPreviews, pathForGuestAsset } from './guest-media-fields'
import { isProjectVideo, originalsBucket, previewsBucket, projectPreviewFile } from './media-fields'
import type { ArchiveKind, ArchiveStorage } from './archive-fields'
import type { Database } from './supabase/types'

type Admin = Extract<Awaited<ReturnType<typeof getProjectAdmin>>, { status: 'admin' }>
type ProjectTable = Exclude<keyof Database['public']['Tables'],
  'projects' | 'visitor_invites' | 'project_members' | 'project_media' | 'guest_media' | 'project_documents' | 'journal_days'>

const portableTables: ProjectTable[] = [
  'project_public_settings', 'project_milestones', 'journal_publications', 'visitor_contributions',
  'helpers', 'helper_work', 'helper_work_archive', 'helper_attendance', 'helper_visibility', 'contacts', 'contact_information', 'contact_document_links', 'budget_settings', 'budget_positions', 'budget_entries',
  'meetings', 'meeting_contacts', 'project_tasks', 'task_dependencies', 'defects', 'defect_history', 'defect_photos', 'day_weather', 'project_weather_settings',
]
const stableOrder: Partial<Record<ProjectTable, string>> = {
  project_public_settings: 'project_id', journal_publications: 'day_id', helper_visibility: 'project_id',
  contact_document_links: 'contact_id', helper_attendance: 'day_id', budget_settings: 'project_id', meeting_contacts: 'contact_id', defect_photos: 'photo_id', day_weather: 'day_id', project_weather_settings: 'project_id', task_dependencies: 'predecessor_id',
}
const sheetNames: Partial<Record<ProjectTable, string>> = {
  helpers: 'Helfer', helper_work: 'Arbeitszeiten', helper_work_archive: 'Historische Arbeitszeiten', helper_attendance: 'Bautag-Anwesenheiten', contacts: 'Kontakte', budget_positions: 'Budgetpositionen',
  budget_entries: 'Buchungen', meetings: 'Besprechungen', project_tasks: 'Bauzeitenplan', task_dependencies: 'Aufgabenabhängigkeiten', defects: 'Mängel', day_weather: 'Wetter',
}

export type AssetFile = {
  id: string; bucket: string; key: string; name: string; bytes: number; original: boolean; archive?: { path: string | null; sha256: string | null; storage: ArchiveStorage };
}
const ext: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'application/pdf': 'pdf',
  'text/plain': 'txt', 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3',
}

export async function readProjectArchive({ client, projectId }: Admin) {
  const [days, photos, guests, documents, archival, datasets] = await Promise.all([
    collectRows((from, to) => client.from('journal_days').select('*').eq('project_id', projectId).order('day_date').order('id').range(from, to)),
    collectRows((from, to) => client.from('project_media').select('*').eq('project_id', projectId)
      .in('status', ['ready', 'original_only']).order('id').range(from, to)),
    collectRows((from, to) => client.from('guest_media').select('id, project_id, contribution_id, original_name, original_mime, original_bytes, preview_mime, preview_bytes, state, created_at, annotations')
      .eq('project_id', projectId).in('state', ['ready', 'original_only']).order('id').range(from, to)),
    collectRows((from, to) => client.from('project_documents').select('*').eq('project_id', projectId)
      .eq('state', 'ready').order('id').range(from, to)),
    collectRows((from, to) => client.from('archive_assets').select('source_kind, source_id, copy_path, sha256, storage_state')
      .eq('project_id', projectId).order('id').range(from, to)),
    Promise.all(portableTables.map(async (table) => ({
      table,
      rows: await collectRows(async (from, to) => {
        let query = client.from(table).select('*').eq('project_id', projectId).order(stableOrder[table] ?? 'id')
        if (table === 'task_dependencies') query = query.order('task_id')
        if (table === 'contact_document_links') query = query.order('document_id')
        if (table === 'helper_attendance') query = query.order('helper_id')
        const result = await query.range(from, to)
        if ((table === 'helper_attendance' || table === 'helper_work_archive' || table === 'contact_information' || table === 'contact_document_links') &&
            (result.error?.code === 'PGRST205' || result.error?.code === '42P01')) return { data: [], error: null }
        return result
      }),
    }))),
  ])
  if (!days || !photos || !guests || !documents || !archival || datasets.some(({ rows }) => !rows)) return null
  const bySource = new Map(archival.map((row) => [row.source_kind + row.source_id, row]))
  function archive(kind: ArchiveKind, id: string) {
    const row = bySource.get(kind + id)
    return row && { path: row.copy_path, sha256: row.sha256, storage: row.storage_state }
  }
  const files: AssetFile[] = []
  for (const item of photos) {
    files.push({ id: item.id, bucket: originalsBucket, key: `${projectId}/${item.id}/original`,
      name: `medien/${item.id}/original.${ext[item.original_mime]}`, bytes: item.original_bytes, original: true, archive: archive('photo', item.id) })
    if (item.preview_bytes) files.push({ id: item.id, bucket: previewsBucket, key: `${projectId}/${item.id}/${projectPreviewFile(item.original_mime)}`,
      name: `medien/${item.id}/vorschau.${isProjectVideo(item.original_mime) ? 'mp4' : 'webp'}`, bytes: item.preview_bytes, original: false })
  }
  for (const item of guests) {
    files.push({ id: item.id, bucket: guestOriginals, key: pathForGuestAsset(projectId, item.id, 'original'),
      name: `gastmedien/${item.id}/original.${ext[item.original_mime]}`, bytes: item.original_bytes, original: true, archive: archive('guest', item.id) })
    if (item.preview_bytes && item.preview_mime) files.push({
      id: item.id, bucket: guestPreviews, key: pathForGuestAsset(projectId, item.id, 'preview'),
      name: `gastmedien/${item.id}/vorschau.${ext[item.preview_mime]}`, bytes: item.preview_bytes, original: false,
    })
  }
  for (const item of documents) files.push({ id: item.id, bucket: documentBucket, key: documentPath(projectId, item.id),
    name: `dokumente/${item.id}/original.${ext[item.mime]}`, bytes: item.bytes, original: true, archive: archive('document', item.id) })

  const records = new Map(datasets.map(({ table, rows }) => [table, (rows ?? []) as Record<string, unknown>[]]))
  const publishedIds = new Set((records.get('journal_publications') ?? []).map((row) => row.day_id))
  const settings = records.get('project_public_settings')?.[0]
  return { days, photos, guests, documents, records, files, publishedIds, name: typeof settings?.name === 'string' ? settings.name : 'Casa del Holei' }
}

export type ProjectArchive = NonNullable<Awaited<ReturnType<typeof readProjectArchive>>>

export function archiveWorkbook(data: ProjectArchive): ExportTable[] {
  const sheets: ExportTable[] = [{
    name: 'Bautage', headers: ['Datum', 'Titel', 'Kurzfassung', 'Bauphase', 'Gewerk', 'Wetter', 'Stand', 'Tagesbericht', 'Offene Punkte', 'Nächste Schritte'],
    rows: data.days.map((row) => [row.day_date, row.title, row.summary, row.phase, row.trade, row.weather,
      data.publishedIds.has(row.id) ? 'Veröffentlicht' : 'Entwurf', row.blocks.map((block) => block.text).join('\n'), row.open_issues, row.next_steps]),
  }]
  for (const [table, rows] of data.records) {
    if (table === 'helper_work' && data.records.get('helper_work_archive')?.length) continue
    const name = sheetNames[table]
    if (!name) continue
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((field) => field !== 'project_id')
    sheets.push({ name, headers: keys.length ? keys : ['Einträge'],
      rows: rows.map((row) => keys.map((key) => exportValue(row[key]))) })
  }
  for (const kind of ['invoice', 'payment']) {
    const rows = (data.records.get('budget_entries') ?? []).filter((row) => row.kind === kind)
    sheets.push({ name: kind === 'invoice' ? 'Rechnungen' : 'Zahlungen',
      headers: ['ID', 'Budgetposition', 'Zuordnung', 'Bezeichnung', 'Datum', 'Fälligkeit', 'Betrag in EUR'],
      rows: rows.map((row) => [exportValue(row.id), exportValue(row.position_id), exportValue(row.parent_id),
        exportValue(row.reference), exportValue(row.entry_date), exportValue(row.due_date), Number(row.amount_cents) / 100]),
    })
  }
  return sheets
}

function exportValue(value: unknown) {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (value == null) return ''
  return JSON.stringify(value).slice(0, 32000)
}

function escaped(value: string) {
  return value.replace(/[&<>"']/g, (key) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[key]!)
}

export function archiveHtml(data: ProjectArchive) {
  const imagePaths = new Map(data.files.filter((file) => !file.original).map((file) => [file.id, file.name]))
  const attachmentsByDay = new Map<string, typeof data.guests>()
  const contributions = new Map((data.records.get('visitor_contributions') ?? []).map((row) => [row.id, row]))
  for (const image of data.guests) {
    const day = contributions.get(image.contribution_id)?.day_id
    if (typeof day === 'string') attachmentsByDay.set(day, [...(attachmentsByDay.get(day) ?? []), image])
  }
  const lines = data.days.map((day) => {
    const body = day.blocks.map((block) => {
      const tag = block.kind === 'heading' ? 'h3' : block.kind === 'quote' ? 'blockquote' : 'p'
      return block.text ? `<${tag}>${escaped(block.text)}</${tag}>` : ''
    }).join('')
    const regular = data.photos.filter((item) => item.day_id === day.id).map((item) => ({
      id: item.id, title: item.caption, video: isProjectVideo(item.original_mime),
    }))
    const files = [...regular, ...(attachmentsByDay.get(day.id) ?? []).map((item) => ({
      id: item.id, title: '', video: item.preview_mime === 'video/mp4',
    }))]
    const media = files.map((item) => {
      const path = imagePaths.get(item.id)
      if (!path) return ''
      const content = item.video ? `<video controls preload="none" src="${path}"></video>` : `<img loading="lazy" src="${path}" alt="${escaped(item.title)}">`
      return `<figure>${content}<figcaption>${escaped(item.title)}</figcaption></figure>`
    }).join('')
    return `<article id="${day.id}"><h2>${escaped(day.title)}</h2><p>${formatDate(day.day_date)} · ${data.publishedIds.has(day.id) ? 'Veröffentlicht' : 'Entwurf'}</p><p>${escaped(day.summary)}</p>${body}
      <p>${escaped(day.work_done)}</p><p>${escaped(day.moments)}</p>${media}</article>`
  })
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(data.name)} · Archiv</title><style>body{font:1rem system-ui;max-width:60rem;margin:auto;padding:1rem;background:#fbf7f0;color:#493e35}article{border-top:1px solid #cbb69b;padding:1rem 0}img,video{max-width:100%;max-height:34rem}figure{margin:1rem 0}p,blockquote{white-space:pre-wrap}a{color:#763c29}</style></head>
<body><h1>${escaped(data.name)} · Privatarchiv</h1><nav aria-label="Inhaltsverzeichnis"><ol>${data.days.map((day) =>
    `<li><a href="#${day.id}">${formatDate(day.day_date)} · ${escaped(day.title)}</a></li>`).join('')}</ol></nav>
${lines.join('')}</body></html>`
}
