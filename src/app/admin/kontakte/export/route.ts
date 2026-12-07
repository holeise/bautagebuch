import { contactFilter, contactQuery } from '@/lib/contact-directory'
import { contactPdf, contactVCards, contactXlsx } from '@/lib/contact-exports'
import { collectRows, download } from '@/lib/export-files'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export async function GET(request: Request) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const params = new URL(request.url).searchParams
  const format = params.get('format')
  if (format !== 'karte' && format !== 'liste' && format !== 'xlsx' && format !== 'vcf') return new Response('Wähle ein Exportformat.', { status: 400 })
  const single = params.get('kontakt')
  const selection = params.get('auswahl') ?? 'gefiltert'
  const ids = single !== null ? [single] : selection === 'markiert' ? [...new Set(params.getAll('markiert'))] : undefined
  if (ids && (!ids.length || ids.length > 100 || ids.some((id) => !isUuid(id)))) return new Response('Markiere mindestens eine gültige Karteikarte.', { status: 400 })

  const filter = contactFilter(selection === 'gefiltert' && !single ? Object.fromEntries(params) : {})
  const contacts = await collectRows((from, to) => contactQuery(access, filter, ids).range(from, to))
  if (!contacts) return new Response('Der Kontakt-Export konnte nicht geladen werden.', { status: 503 })
  if (!contacts.length || (ids && contacts.length !== ids.length)) return new Response('Keine passenden Kontakte für den Export.', { status: 404 })
  if (format === 'vcf') return download(contactVCards(contacts), 'text/vcard; charset=utf-8', 'casa-del-holei-kontakte.vcf')

  const includeNotes = params.get('notizen') === 'on'
  const includeFiles = params.get('dateien') === 'on'
  const idsByBatch: string[][] = []
  contacts.forEach(({ id }, index) => {
    if (index % 100 === 0) idsByBatch.push([])
    idsByBatch.at(-1)!.push(id)
  })
  const supplements = []
  for (const batch of idsByBatch) {
    const [notes, files] = await Promise.all([
      includeNotes ? collectRows((from, to) => client.from('contact_information').select('*')
        .eq('project_id', projectId).in('contact_id', batch).order('entry_date', { ascending: false })
        .order('created_at', { ascending: false }).order('id').range(from, to)) : [],
      includeFiles ? collectRows((from, to) => client.from('contact_attachments').select('*')
        .eq('project_id', projectId).eq('state', 'ready').in('contact_id', batch).order('created_at', { ascending: false }).order('id').range(from, to)) : [],
    ])
    if (!notes || !files) return new Response('Notizen oder Anhänge konnten nicht vollständig geladen werden.', { status: 503 })
    supplements.push({ notes, files })
  }
  const notes = supplements.flatMap((batch) => batch.notes)
  const files = supplements.flatMap((batch) => batch.files)
  if (format === 'xlsx') return download(await contactXlsx(contacts, notes, files, includeNotes),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'casa-del-holei-kontakte.xlsx')

  const file = format === 'karte' ? 'casa-del-holei-kontaktkarten.pdf' : 'casa-del-holei-kontaktliste.pdf'
  const result = download(contactPdf(contacts, notes, files, format === 'liste'), 'application/pdf', file)
  if (params.get('druck') === '1') result.headers.set('Content-Disposition', `inline; filename="${file}"`)
  return result
}
