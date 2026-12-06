import { saveDefect } from '@/app/actions/defects'
import { defectStates, priorities, type Defect } from '@/lib/defect-fields'
import { ActionForm } from './action-form'
import { TextArea, TextField } from './form-fields'

type Choices = { id: string; title: string }[]

export function DefectForm({ defect, contacts, tasks, days }: { defect?: Defect; contacts: Choices; tasks: Choices; days: Choices }) {
  const selectors = [
    { field: 'contact', label: 'Verantwortlicher Kontakt', rows: contacts, selected: defect?.contact_id },
    { field: 'task', label: 'Aufgabe im Bauzeitenplan', rows: tasks, selected: defect?.task_id },
    { field: 'day', label: 'Bautag', rows: days, selected: defect?.day_id },
  ]
  return <ActionForm action={saveDefect.bind(null, defect?.id ?? null)} submit={defect ? 'Mangel speichern' : 'Mangel anlegen'}>
    <label className="field">Titel<TextField name="title" maxLength={160} required defaultValue={defect?.title} /></label>
    <label className="field">Beschreibung<TextArea name="description" rows={5} maxLength={12000} defaultValue={defect?.description} /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">Erfasst am<TextField name="date" type="date" required defaultValue={defect?.reported_date} /></label>
      <label className="field">Frist<TextField name="due" type="date" defaultValue={defect?.due_date ?? ''} /></label>
      <label className="field">Abschlussdatum<TextField name="closed" type="date" defaultValue={defect?.closed_date ?? ''} /></label>
      <label className="field">Gewerk<TextField name="trade" maxLength={120} defaultValue={defect?.trade} /></label>
      <label className="field">Priorität<select name="priority" defaultValue={defect?.priority ?? 'normal'}>
        {Object.entries(priorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label className="field">Status<select name="state" defaultValue={defect?.state ?? 'open'}>
        {Object.entries(defectStates).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      {selectors.map(({ field, label, rows, selected }) => <label className="field" key={field}>{label}
        <select name={field} defaultValue={selected ?? ''}>
          <option value="">Ohne Zuordnung</option>
          {selected && !rows.some(({ id }) => id === selected) && <option value={selected}>Aktuelle Zuordnung</option>}
          {rows.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
        </select>
      </label>)}
    </div>
  </ActionForm>
}
