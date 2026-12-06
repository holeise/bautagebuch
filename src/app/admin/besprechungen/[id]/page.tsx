import Link from 'next/link'
import { notFound } from 'next/navigation'
import { removeMeeting, updateMeeting } from '@/app/actions/meetings'
import { ActionForm } from '@/components/action-form'
import { DocumentList } from '@/components/document-list'
import { Checkbox, TextArea, TextField } from '@/components/form-fields'
import { MeetingSketch } from '@/components/meeting-sketch'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'
import { taskStates } from '@/lib/schedule-fields'

export default async function MeetingDetail({ params }: { params: Promise<{ id: string }> }) {
  const { client, projectId } = await requireProjectAdmin()
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [meeting, contacts, assigned, documents, tasks] = await Promise.all([
    client.from('meetings').select('*').eq('id', id).eq('project_id', projectId).maybeSingle(),
    client.from('contacts').select('id, company, person').eq('project_id', projectId).order('company'),
    client.from('meeting_contacts').select('contact_id').eq('project_id', projectId).eq('meeting_id', id),
    client.from('project_documents').select('id, original_name, state, mime').eq('project_id', projectId).eq('meeting_id', id)
      .order('created_at', { ascending: false }),
    client.from('project_tasks').select('id, title, end_date, state').eq('project_id', projectId).eq('meeting_id', id).order('end_date'),
  ])
  if (meeting.error) return <p className="notice notice-error" role="alert">Die Besprechung konnte nicht geladen werden.</p>
  if (!meeting.data) notFound()
  const item = meeting.data
  const files = documents.data ?? []
  const linked = new Set(assigned.data?.map(({ contact_id }) => contact_id))
  return <div className="page-stack">
    <Link href="/admin/besprechungen" className="text-link">Alle Besprechungen</Link>
    <h1>{item.title}</h1>
    {[contacts, assigned, documents, tasks].some((result) => result.error) &&
      <p className="notice notice-error" role="alert">Ein Teil der Besprechung konnte nicht geladen werden.</p>}
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Besprechungsdaten bearbeiten</summary>
      <ActionForm action={updateMeeting.bind(null, id)} submit="Besprechungsdaten speichern">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">Titel<TextField name="title" maxLength={160} required defaultValue={item.title} /></label>
          <label className="field">Datum<TextField name="date" type="date" required defaultValue={item.meeting_date} /></label>
          <label className="field">Uhrzeit (Berlin)<TextField name="time" type="time" defaultValue={item.meeting_time?.slice(0, 5)} /></label>
          <label className="field">Firma<TextField name="company" maxLength={160} defaultValue={item.company} /></label>
          <label className="field">Gewerk<TextField name="trade" maxLength={120} defaultValue={item.trade} /></label>
        </div>
        <label className="field">Teilnehmer<TextArea name="participants" maxLength={1500} rows={3} defaultValue={item.participants} /></label>
        <fieldset>
          <legend>Verknüpfte Kontakte</legend>
          {contacts.data?.map((contact) => <label className="check-field" key={contact.id}>
            <Checkbox name="contact" value={contact.id} defaultChecked={linked.has(contact.id)} />
            <span>{contact.company}{contact.person && ` · ${contact.person}`}</span>
          </label>)}
        </fieldset>
      </ActionForm>
    </details>
    <MeetingSketch id={id} initial={{ notes: item.notes, sketch: item.sketch, background: item.background_id ?? '' }}
      version={item.sketch_version} backgrounds={files.filter((file) => file.state === 'ready' && file.mime.startsWith('image/'))} />
    <section className="form-panel section-stack">
      <h2>Anhänge und Audio</h2>
      <DocumentList owner={{ kind: 'meeting', id }} files={files} />
    </section>
    <section className="form-panel section-stack">
      <h2>Aufgaben und Fristen</h2>
      <Link href={`/admin/bauzeitenplan?besprechung=${id}`} className="button button-secondary">Aufgaben im Bauzeitenplan verwalten</Link>
      <ul className="section-stack">{tasks.data?.map((task) => <li key={task.id}>
        <Link href={`/admin/bauzeitenplan/${task.id}`} className="text-link">{task.title}</Link> · {formatDate(task.end_date)} · {taskStates[task.state]}
      </li>)}</ul>
    </section>
    <a className="button" href={`/admin/besprechungen/${id}/export`}>Gespeichertes Protokoll als PDF</a>
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Besprechung löschen</summary>
      <ActionForm action={removeMeeting.bind(null, id)} submit="Endgültig löschen" secondary>
        <label className="check-field"><Checkbox name="confirm" required /><span>Diese Besprechung und ihre Notizen dauerhaft löschen.</span></label>
      </ActionForm>
    </details>
  </div>
}
