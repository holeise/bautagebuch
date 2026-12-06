import Link from 'next/link'
import { notFound } from 'next/navigation'
import { attachDefectPhoto, deleteDefect, removeDefectPhoto } from '@/app/actions/defects'
import { ActionForm } from '@/components/action-form'
import { DefectForm } from '@/components/defect-form'
import { Checkbox } from '@/components/form-fields'
import { MarkedPhoto } from '@/components/marked-photo'
import { PhotoMarkEditor } from '@/components/photo-mark-editor'
import { defectStates, priorities } from '@/lib/defect-fields'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'
import { taskChoices } from '@/lib/schedule'

export default async function DefectDetail({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [result, choices, attached, photos, history] = await Promise.all([
    client.from('defects').select('*').eq('id', id).eq('project_id', projectId).maybeSingle(),
    taskChoices(access),
    client.from('defect_photos').select('photo_id, stage').eq('project_id', projectId).eq('defect_id', id).order('created_at'),
    client.from('project_media').select('id, original_name, caption, annotations').eq('project_id', projectId)
      .eq('status', 'ready').not('original_mime', 'like', 'video/%').eq('is_published', false).order('created_at', { ascending: false }).limit(300),
    client.from('defect_history').select('*').eq('project_id', projectId).eq('defect_id', id).order('created_at', { ascending: false }),
  ])
  if (result.error) return <p className="notice notice-error" role="alert">Der Mangel konnte nicht geladen werden.</p>
  if (!result.data) notFound()
  const defect = result.data
  const selectedIds = attached.data?.map((row) => row.photo_id) ?? []
  const stored = selectedIds.length ? await client.from('project_media').select('id, original_name, caption, annotations')
    .eq('project_id', projectId).in('id', selectedIds) : { data: [], error: null }
  const available = photos.data?.filter((photo) => !selectedIds.includes(photo.id)) ?? []

  return <div className="page-stack">
    <Link href="/admin/maengel" className="text-link">Alle Mängel</Link>
    <h1>{defect.title}</h1>
    {(choices.error || attached.error || photos.error || history.error || stored.error) &&
      <p className="notice notice-error" role="alert">Ein Teil der Details konnte nicht geladen werden.</p>}
    <div className="flex flex-wrap gap-3">
      {defect.contact_id && <Link className="text-link" href={`/admin/kontakte/${defect.contact_id}`}>Verantwortlicher Kontakt</Link>}
      {defect.task_id && <Link className="text-link" href={`/admin/bauzeitenplan/${defect.task_id}`}>Verknüpfte Aufgabe</Link>}
      {defect.day_id && <Link className="text-link" href={`/admin/bautagebuch/${defect.day_id}`}>Verknüpfter Bautag</Link>}
    </div>
    <section className="form-panel">
      <DefectForm defect={defect} contacts={choices.contacts} tasks={choices.tasks} days={choices.days} />
    </section>
    <section className="form-panel section-stack">
      <h2>Vorher und nachher</h2>
      {available.length ? <ActionForm action={attachDefectPhoto.bind(null, id)} submit="Foto zuordnen">
        <label className="field">Privates Foto<select name="photo" required defaultValue="">
          <option value="">Foto auswählen</option>
          {available.map((photo) => <option value={photo.id} key={photo.id}>{photo.original_name}</option>)}
        </select></label>
        <label className="field">Zeitpunkt<select name="stage"><option value="before">Vorher</option><option value="after">Nachher</option></select></label>
      </ActionForm> : <p>Lade in der Medienverwaltung ein privates Foto hoch, um es hier zuzuordnen.</p>}
      <Link href="/admin/medien" className="text-link">Zur Medienverwaltung</Link>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['before', 'after'] as const).map((stage) => <section key={stage} className="section-stack">
          <h3>{stage === 'before' ? 'Vorher' : 'Nachher'}</h3>
          {attached.data?.filter((item) => item.stage === stage).map((item) => {
            const photo = stored.data?.find((row) => row.id === item.photo_id)
            if (!photo) return null
            return <div className="panel p-3 section-stack" key={photo.id}>
              <MarkedPhoto id={photo.id} alt={photo.caption || photo.original_name} marks={photo.annotations} />
              <details><summary className="cursor-pointer min-h-11">Foto markieren</summary>
                <PhotoMarkEditor id={photo.id} initial={photo.annotations ?? []} shared={false} />
              </details>
              <details><summary className="cursor-pointer min-h-11">Zuordnung entfernen</summary>
                <ActionForm action={removeDefectPhoto.bind(null, id, photo.id)} submit="Zuordnung entfernen" secondary>
                  <label className="check-field"><Checkbox name="confirm" required /><span>Nur die Zuordnung zum Mangel entfernen.</span></label>
                </ActionForm>
              </details>
            </div>
          })}
        </section>)}
      </div>
    </section>
    <section className="form-panel section-stack">
      <h2>Bearbeitungsverlauf</h2>
      <ol className="section-stack">{history.data?.map((row) => <li key={row.id}>
        {new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }).format(new Date(row.created_at))}
        {' · '}{defectStates[row.state]}{' · '}{priorities[row.priority]}{row.due_date ? ` · Frist ${formatDate(row.due_date)}` : ''}
      </li>)}</ol>
    </section>
    <a className="button button-secondary" href={`/admin/maengel/export?id=${id}`}>Mangel als PDF</a>
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Mangel löschen</summary>
      <ActionForm action={deleteDefect.bind(null, id)} submit="Endgültig löschen" secondary>
        <label className="check-field"><Checkbox name="confirm" required /><span>Diesen Mangel und seinen Verlauf löschen.</span></label>
      </ActionForm>
    </details>
  </div>
}
