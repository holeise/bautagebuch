import { saveTask } from '@/app/actions/schedule'
import { taskStates, type ProjectTask } from '@/lib/schedule-fields'
import { ActionForm } from './action-form'
import { Checkbox, TextArea, TextField } from './form-fields'

type Choices = { id: string; title: string }[]

export function TaskForm({ task, meeting, days, contacts, meetings, tasks }: {
  task?: ProjectTask; meeting?: string; days: Choices; contacts: Choices; meetings: Choices; tasks: Choices
}) {
  const selectors = [
    { field: 'contact', label: 'Zuständiger Kontakt', items: contacts, selected: task?.contact_id },
    { field: 'meeting', label: 'Besprechung', items: meetings, selected: task?.meeting_id ?? meeting },
    { field: 'day', label: 'Bautag', items: days, selected: task?.day_id },
    { field: 'predecessor', label: 'Vorgängeraufgabe', items: tasks.filter((item) => item.id !== task?.id), selected: task?.predecessor_id },
  ]
  return <ActionForm action={saveTask.bind(null, task?.id ?? null)} submit={task ? 'Aufgabe speichern' : 'Aufgabe anlegen'}>
    <label className="field">Titel<TextField name="title" maxLength={160} required defaultValue={task?.title} /></label>
    <label className="field">Beschreibung<TextArea name="description" rows={3} maxLength={4000} defaultValue={task?.description} /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">Bauabschnitt<TextField name="section" maxLength={120} defaultValue={task?.section} /></label>
      <label className="field">Gewerk<TextField name="trade" maxLength={120} defaultValue={task?.trade} /></label>
      <label className="field">Soll-Start<TextField name="start" type="date" required defaultValue={task?.start_date} /></label>
      <label className="field">Soll-Ende<TextField name="end" type="date" required defaultValue={task?.end_date} /></label>
      <label className="field">Ist-Start<TextField name="actualStart" type="date" defaultValue={task?.actual_start ?? ''} /></label>
      <label className="field">Ist-Ende<TextField name="actualEnd" type="date" defaultValue={task?.actual_end ?? ''} /></label>
      <label className="field">Fortschritt in Prozent<TextField name="progress" type="number" min={0} max={100} required defaultValue={task?.progress ?? 0} /></label>
      <label className="field">Status<select name="state" defaultValue={task?.state ?? 'open'}>
        {Object.entries(taskStates).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
      {selectors.map(({ field, label, items, selected }) => <label className="field" key={field}>{label}
        <select name={field} defaultValue={selected ?? ''}>
          <option value="">Ohne Zuordnung</option>
          {selected && !items.some(({ id }) => id === selected) && <option value={selected}>Aktuelle Zuordnung</option>}
          {items.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
        </select>
      </label>)}
    </div>
    <label className="check-field"><Checkbox name="milestone" defaultChecked={task?.milestone} /><span>Meilenstein am Soll-Enddatum</span></label>
    <label className="check-field"><Checkbox name="share" defaultChecked={task?.share_milestone} />
      <span>Titel und Datum des Meilensteins für eingeladene Besucher freigeben.</span>
    </label>
  </ActionForm>
}
