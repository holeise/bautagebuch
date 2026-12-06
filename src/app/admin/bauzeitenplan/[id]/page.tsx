import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteTask } from '@/app/actions/schedule'
import { ActionForm } from '@/components/action-form'
import { Checkbox } from '@/components/form-fields'
import { TaskForm } from '@/components/task-form'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'
import { taskChoices } from '@/lib/schedule'

export default async function TaskDetail({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [result, choices, defects] = await Promise.all([
    client.from('project_tasks').select('*').eq('project_id', projectId).eq('id', id).maybeSingle(),
    taskChoices(access),
    client.from('defects').select('id, title').eq('project_id', projectId).eq('task_id', id).order('title'),
  ])
  if (result.error) return <p className="notice notice-error" role="alert">Die Aufgabe konnte nicht geladen werden.</p>
  if (!result.data) notFound()
  const task = result.data
  return <div className="page-stack">
    <Link href="/admin/bauzeitenplan" className="text-link">Zum Bauzeitenplan</Link>
    <h1>{task.title}</h1>
    <div className="flex flex-wrap gap-3">
      {task.meeting_id && <Link className="text-link" href={`/admin/besprechungen/${task.meeting_id}`}>Besprechung</Link>}
      {task.contact_id && <Link className="text-link" href={`/admin/kontakte/${task.contact_id}`}>Zuständiger Kontakt</Link>}
      {task.day_id && <Link className="text-link" href={`/admin/bautagebuch/${task.day_id}`}>Zugehöriger Bautag</Link>}
      {task.predecessor_id && <Link className="text-link" href={`/admin/bauzeitenplan/${task.predecessor_id}`}>Vorgängeraufgabe</Link>}
    </div>
    {Boolean(defects.data?.length) && <section className="form-panel section-stack">
      <h2>Verknüpfte Mängel</h2>
      <ul>{defects.data?.map((defect) => <li key={defect.id}>
        <Link className="text-link" href={`/admin/maengel/${defect.id}`}>{defect.title}</Link>
      </li>)}</ul>
    </section>}
    {(choices.error || defects.error) && <p className="notice notice-error" role="alert">Verknüpfbare Einträge konnten nicht vollständig geladen werden.</p>}
    <section className="form-panel"><TaskForm task={task} {...choices} /></section>
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Aufgabe löschen</summary>
      <ActionForm action={deleteTask.bind(null, id)} submit="Endgültig löschen" secondary>
        <label className="check-field"><Checkbox name="confirm" required /><span>Diese Aufgabe und einen eventuell freigegebenen Meilenstein löschen.</span></label>
      </ActionForm>
    </details>
  </div>
}
