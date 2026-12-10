import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteContact } from '@/app/actions/contacts'
import { ActionForm } from '@/components/action-form'
import { ContactActions, ContactDetails } from '@/components/contact-details'
import { ContactAttachments } from '@/components/contact-attachments'
import { ContactExportForm } from '@/components/contact-export-form'
import { ContactInformationList } from '@/components/contact-information'
import { Checkbox } from '@/components/form-fields'
import type { ArchiveStorage } from '@/lib/archive-fields'
import { contactSearchPattern } from '@/lib/contact-directory'
import { collectRows } from '@/lib/export-files'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export default async function ContactDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ dateisuche?: string }>
}) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const { data: contact, error } = await client.from('contacts').select('*').eq('id', id).eq('project_id', projectId).maybeSingle()
  if (error) return <p className="notice notice-error" role="alert">Der Kontakt konnte nicht geladen werden.</p>
  if (!contact) notFound()

  const { dateisuche } = await searchParams
  const search = typeof dateisuche === 'string' ? dateisuche.trim().slice(0, 120) : ''
  let existing = client.from('project_documents').select('id, original_name').eq('project_id', projectId)
    .eq('state', 'ready').eq('removal_pending', false).order('created_at', { ascending: false }).order('id')
  if (search) existing = existing.ilike('original_name', contactSearchPattern(search))
  const [files, information, available, positions, tasks, defects, meetingLinks] = await Promise.all([
    collectRows((from, to) => client.from('contact_attachments').select('*').eq('project_id', projectId).eq('contact_id', id)
      .order('created_at', { ascending: false }).order('id').range(from, to)),
    collectRows((from, to) => client.from('contact_information').select('*').eq('project_id', projectId).eq('contact_id', id)
      .order('entry_date', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    existing.limit(60),
    client.from('budget_positions').select('id, title, day_id').eq('project_id', projectId).eq('contact_id', id).order('title'),
    client.from('project_tasks').select('id, title, day_id').eq('project_id', projectId).eq('contact_id', id).order('title'),
    client.from('defects').select('id, title, day_id').eq('project_id', projectId).eq('contact_id', id).order('title'),
    client.from('meeting_contacts').select('meeting_id').eq('project_id', projectId).eq('contact_id', id),
  ])
  const dayIds = Array.from(new Set([...(positions.data ?? []), ...(tasks.data ?? []), ...(defects.data ?? [])]
    .flatMap(({ day_id }) => day_id ? [day_id] : [])))
  const meetingIds = meetingLinks.data?.map(({ meeting_id }) => meeting_id) ?? []
  const fileBatches: string[][] = []
  files?.forEach(({ id }, index) => {
    if (index % 80 === 0) fileBatches.push([])
    fileBatches.at(-1)!.push(id)
  })
  const [meetings, days, assets] = await Promise.all([
    meetingIds.length ? client.from('meetings').select('id, title').eq('project_id', projectId)
      .in('id', meetingIds).order('meeting_date', { ascending: false }) : null,
    dayIds.length ? client.from('journal_days').select('id, title').eq('project_id', projectId)
      .in('id', dayIds).order('day_date', { ascending: false }) : null,
    Promise.all(fileBatches.map((batch) => client.from('archive_assets').select('source_id, storage_state')
      .eq('project_id', projectId).eq('source_kind', 'document').in('source_id', batch))),
  ])
  const archive = new Map<string, ArchiveStorage>(assets.flatMap(({ data }) =>
    data?.map(({ source_id, storage_state }) => [source_id, storage_state] as const) ?? []))
  return <div className="page-stack">
    <Link href="/admin/kontakte" className="text-link">Alle Kontakte</Link>
    <h1>{contact.company}</h1>
    <section className="form-panel section-stack contact-detail-fields">
      <h2>Kontaktstammdaten</h2>
      <ContactDetails contact={contact} />
      <ContactActions contact={contact} />
      <div className="flex flex-wrap gap-2">
        <Link href={`/admin/kontakte/${id}/bearbeiten`} className="button">Karteikarte bearbeiten</Link>
        <a href={`/admin/kontakte/export?kontakt=${id}&format=karte&druck=1`} target="_blank" rel="noreferrer" className="button button-secondary">Karteikarte drucken</a>
      </div>
      <details>
        <summary>Kontakt exportieren</summary>
        <ContactExportForm id={id} />
      </details>
    </section>
    <ContactInformationList contact={id} entries={information} />
    <ContactAttachments contact={id} files={files} available={available.data} archive={archive} search={search} />
    {[positions.error, tasks.error, defects.error, meetingLinks.error, meetings?.error, days?.error].some(Boolean) &&
      <p className="notice notice-error" role="alert">Ein Teil der Verknüpfungen konnte nicht geladen werden.</p>}
    {[
      { heading: 'Bautage', path: 'bautagebuch', rows: days?.data },
      { heading: 'Budgetpositionen', path: 'budget', rows: positions.data },
      { heading: 'Bauaufgaben', path: 'bauzeitenplan', rows: tasks.data },
      { heading: 'Mängel', path: 'maengel', rows: defects.data },
      { heading: 'Besprechungen', path: 'besprechungen', rows: meetings?.data },
    ].map(({ heading, path, rows }) => Boolean(rows?.length) && <section className="form-panel section-stack" key={path}>
      <h2>{heading}</h2>
      <ul>{rows?.map((row) => <li key={row.id}><Link className="text-link" href={`/admin/${path}/${row.id}`}>{row.title}</Link></li>)}</ul>
    </section>)}
    <details className="form-panel">
      <summary>Kontakt löschen</summary>
      <ActionForm action={deleteContact.bind(null, id)} submit="Kontakt endgültig löschen" secondary>
        <label className="check-field"><Checkbox name="confirm" required /><span>Diesen Kontakt und seine Kontakthistorie dauerhaft löschen.</span></label>
      </ActionForm>
    </details>
  </div>
}
