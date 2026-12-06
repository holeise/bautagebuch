import { DocumentList } from '@/components/document-list'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteContact } from '@/app/actions/contacts'
import { ActionForm } from '@/components/action-form'
import { ContactForm } from '@/components/contact-form'
import { Checkbox } from '@/components/form-fields'
import { emailHref, phoneHref, webHref } from '@/lib/contact-fields'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'

export default async function ContactDetail({ params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [{ data, error }, files, positions, tasks, defects, meetingLinks] = await Promise.all([
    client.from('contacts').select('*').eq('id', id).eq('project_id', projectId).maybeSingle(),
    client.from('project_documents').select('id, original_name, state').eq('project_id', projectId).eq('contact_id', id).order('created_at', { ascending: false }),
    client.from('budget_positions').select('id, title').eq('project_id', projectId).eq('contact_id', id).order('title'),
    client.from('project_tasks').select('id, title').eq('project_id', projectId).eq('contact_id', id).order('title'),
    client.from('defects').select('id, title').eq('project_id', projectId).eq('contact_id', id).order('title'),
    client.from('meeting_contacts').select('meeting_id').eq('project_id', projectId).eq('contact_id', id),
  ])
  if (error) return <p className="notice notice-error" role="alert">Der Kontakt konnte nicht geladen werden.</p>
  if (!data) notFound()
  const meetingIds = meetingLinks.data?.map((row) => row.meeting_id) ?? []
  const meetings = meetingIds.length ? await client.from('meetings').select('id, title')
    .eq('project_id', projectId).in('id', meetingIds).order('meeting_date', { ascending: false }) : null
  const links = [
    { href: phoneHref(data.phone), label: 'Festnetz anrufen' },
    { href: phoneHref(data.mobile), label: 'Mobil anrufen' },
    { href: emailHref(data.email), label: 'E-Mail schreiben' },
    { href: webHref(data.website), label: 'Website öffnen' },
  ]
  return <div className="page-stack">
    <Link href="/admin/kontakte" className="text-link">Alle Kontakte</Link>
    <h1>{data.company}</h1>
    <div className="flex flex-wrap gap-2">
      {links.map(({ href, label }) => href && <a href={href} key={label} className="button button-secondary">{label}</a>)}
    </div>
    <section className="form-panel"><ContactForm contact={data} /></section>
    {[positions.error, tasks.error, defects.error, meetingLinks.error, meetings?.error].some(Boolean) &&
      <p className="notice notice-error" role="alert">Ein Teil der Verknüpfungen konnte nicht geladen werden.</p>}
    {[
      { heading: 'Budgetpositionen', path: 'budget', rows: positions.data },
      { heading: 'Bauaufgaben', path: 'bauzeitenplan', rows: tasks.data },
      { heading: 'Mängel', path: 'maengel', rows: defects.data },
      { heading: 'Besprechungen', path: 'besprechungen', rows: meetings?.data },
    ].map(({ heading, path, rows }) => Boolean(rows?.length) && <section className="form-panel section-stack" key={path}>
      <h2>{heading}</h2>
      <ul>{rows?.map((row) => <li key={row.id}><Link className="text-link" href={`/admin/${path}/${row.id}`}>{row.title}</Link></li>)}</ul>
    </section>)}
    <section className="form-panel section-stack">
      <h2>Dokumente</h2>
      {files.error ? <p className="notice notice-error" role="alert">Die Dokumente konnten nicht geladen werden.</p>
        : <DocumentList owner={{ kind: 'contact', id }} files={files.data ?? []} />}
    </section>
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Kontakt löschen</summary>
      <ActionForm action={deleteContact.bind(null, id)} submit="Kontakt endgültig löschen" secondary>
        <label className="check-field"><Checkbox name="confirm" required /><span>Diesen Kontakt dauerhaft löschen.</span></label>
      </ActionForm>
    </details>
  </div>
}
