import Link from 'next/link'
import { notFound } from 'next/navigation'
import { changePredecessor, deleteTask } from '@/app/actions/schedule'
import { ActionForm } from '@/components/action-form'
import { Checkbox } from '@/components/form-fields'
import { TaskForm } from '@/components/task-form'
import { formatDate } from '@/lib/format'
import { isUuid } from '@/lib/journal'
import { requireProjectAdmin } from '@/lib/project'
import { taskChoices } from '@/lib/schedule'

export default async function TaskDetail({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireProjectAdmin()
  const { client, projectId } = access
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [result, choices, defects, dependencies] = await Promise.all([
    client.from('project_tasks').select('*').eq('project_id', projectId).eq('id', id).maybeSingle(),
    taskChoices(access),
    client.from('defects').select('id, title').eq('project_id', projectId).eq('task_id', id).order('title'),
    client.from('task_dependencies').select('predecessor_id').eq('project_id', projectId).eq('task_id', id).order('predecessor_id'),
  ])
  if (result.error) return <p className="notice notice-error" role="alert">Die Aufgabe konnte nicht geladen werden.</p>
  if (!result.data) notFound()
  const task = result.data
  const related = Array.from(new Set([task.predecessor_id, ...(dependencies.data ?? []).map(({ predecessor_id }) => predecessor_id)]))
    .filter((item): item is string => item !== null)
  const predecessors = related.length ? await client.from('project_tasks').select('id, title, end_date, actual_end')
    .eq('project_id', projectId).in('id', related).order('title') : { data: [], error: null }
  const dateConflict = predecessors.data?.map((row) => row.actual_end ?? row.end_date).sort().at(-1)
  const next = dateConflict && dateConflict >= task.start_date ? new Date(Date.parse(dateConflict) + 86400000).toISOString().slice(0, 10) : null
  const available = choices.tasks.filter((item) => item.id !== id && !related.includes(item.id))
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
    {(choices.error || defects.error || dependencies.error || predecessors.error) && <p className="notice notice-error" role="alert">Verknüpfbare Einträge konnten nicht vollständig geladen werden.</p>}
    <section className="form-panel section-stack">
      <h2>Vorgänger und Terminüberschneidungen</h2>
      {next && <p className="notice" role="status">Die Aufgabe beginnt, bevor alle Vorgänger enden. Prüfe einen Soll-Start ab {formatDate(next)} und passe die Termine bei Bedarf im Formular an.</p>}
      {!related.length && <p>Es sind keine Vorgänger verknüpft.</p>}
      {predecessors.data?.map((row) => <div key={row.id} className="panel p-3 section-stack">
        <Link className="text-link" href={`/admin/bauzeitenplan/${row.id}`}>{row.title}</Link>
        <p>Ende {formatDate(row.actual_end ?? row.end_date)}</p>
        {row.id !== task.predecessor_id && <ActionForm action={changePredecessor.bind(null, id, row.id)} submit="Abhängigkeit entfernen" secondary>{null}</ActionForm>}
      </div>)}
      {available.length > 0 && <ActionForm action={changePredecessor.bind(null, id, null)} submit="Weiteren Vorgänger hinzufügen" secondary>
        <label className="field">Weitere Vorgängeraufgabe
          <select name="next_predecessor" required defaultValue=""><option value="">Bitte auswählen</option>
            {available.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
          </select>
        </label>
      </ActionForm>}
    </section>
    <section className="form-panel"><TaskForm task={task} {...choices} /></section>
    <details className="form-panel">
      <summary className="cursor-pointer min-h-11 font-semibold">Aufgabe löschen</summary>
      <ActionForm action={deleteTask.bind(null, id)} submit="Endgültig löschen" secondary>
        <label className="check-field"><Checkbox name="confirm" required /><span>Diese Aufgabe und einen eventuell freigegebenen Meilenstein löschen.</span></label>
      </ActionForm>
    </details>
  </div>
}
