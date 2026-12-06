import { deleteBudgetEntry, saveBudgetEntry, saveBudgetPosition } from '@/app/actions/budget'
import { entryLabels, type BudgetEntry, type BudgetKind, type BudgetPosition } from '@/lib/budget-fields'
import { formatDate } from '@/lib/format'
import { ActionForm } from './action-form'
import { Checkbox, TextField } from './form-fields'

type Choices = {
  contacts: { id: string; company: string }[]
  days: { id: string; day_date: string; title: string }[]
}

export function PositionForm({ position, contacts, days }: Choices & { position?: BudgetPosition }) {
  return <ActionForm action={saveBudgetPosition.bind(null, position?.id ?? null)} submit={position ? 'Position speichern' : 'Position anlegen'}>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">Bezeichnung<TextField name="title" maxLength={160} required defaultValue={position?.title} /></label>
      <label className="field">Geplant in EUR<TextField name="planned" inputMode="decimal" required defaultValue={position ? (position.planned_cents / 100).toFixed(2).replace('.', ',') : ''} /></label>
      <label className="field">Gewerk<TextField name="trade" maxLength={120} defaultValue={position?.trade} /></label>
      <label className="field">Kostenkategorie<TextField name="category" maxLength={120} defaultValue={position?.category} /></label>
      <label className="field">DIN-276-Kostengruppe<TextField name="din" inputMode="numeric" pattern="[0-9]{3}" maxLength={3} defaultValue={position?.din_group} /></label>
      <label className="field">Firma/Kontakt<select name="contact" defaultValue={position?.contact_id ?? ''}>
        <option value="">Ohne Kontakt</option>
        {contacts.map((contact) => <option value={contact.id} key={contact.id}>{contact.company}</option>)}
      </select></label>
      <label className="field">Bautag<select name="day" defaultValue={position?.day_id ?? ''}>
        <option value="">Ohne Bautag</option>
        {position?.day_id && !days.some(({ id }) => id === position.day_id) && <option value={position.day_id}>Aktuelle Zuordnung</option>}
        {days.map((day) => <option value={day.id} key={day.id}>{formatDate(day.day_date)} · {day.title}</option>)}
      </select></label>
    </div>
  </ActionForm>
}

export function LedgerForm({ position, kind, entry, parents }: {
  position: string; kind: BudgetKind; entry?: BudgetEntry; parents: BudgetEntry[]
}) {
  const wantsParent = !entry && (kind === 'variation' || kind === 'payment' || kind === 'invoice')
  const requiredParent = kind === 'variation' || kind === 'payment'
  if (wantsParent && requiredParent && !parents.length) {
    return <p>{kind === 'payment' ? 'Lege zuerst die zugehörige Rechnung an.' : 'Lege zuerst den zugehörigen Auftrag an.'}</p>
  }
  return <ActionForm action={saveBudgetEntry.bind(null, position, kind, entry?.id ?? null)}
    submit={entry ? `${entryLabels[kind]} speichern` : `${entryLabels[kind]} erfassen`}>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">Nummer oder Bezeichnung<TextField name="reference" maxLength={160} required defaultValue={entry?.reference} /></label>
      <label className="field">Betrag in EUR<TextField name="amount" inputMode="decimal" required
        defaultValue={entry ? (entry.amount_cents / 100).toFixed(2).replace('.', ',') : ''} /></label>
      <label className="field">Datum<TextField name="date" type="date" required defaultValue={entry?.entry_date} /></label>
      {kind === 'invoice' ? <label className="field">Fällig am<TextField name="due" type="date" defaultValue={entry?.due_date ?? ''} /></label>
        : <input name="due" type="hidden" value="" />}
      {wantsParent ? <label className="field">{kind === 'payment' ? 'Rechnung' : 'Auftrag'}
        <select name="parent" required={requiredParent} defaultValue="">
          <option value="">{requiredParent ? 'Bitte auswählen' : 'Ohne Auftrag'}</option>
          {parents.map((parent) => <option value={parent.id} key={parent.id}>{parent.reference} · {formatDate(parent.entry_date)}</option>)}
        </select>
      </label> : <input name="parent" type="hidden" value={entry?.parent_id ?? ''} />}
    </div>
  </ActionForm>
}

export function DeleteBudgetForm({ position, entry }: { position: string; entry?: string }) {
  return <ActionForm action={deleteBudgetEntry.bind(null, position, entry ?? null)} submit="Endgültig löschen" secondary>
    <label className="check-field"><Checkbox name="confirm" required /><span>{entry ? 'Diesen Eintrag löschen.' : 'Diese Budgetposition löschen.'}</span></label>
  </ActionForm>
}
