import { deleteHelperWork, saveHelper, saveHelperWork } from '@/app/actions/helpers'
import type { Helper, HelperWorkRow } from '@/lib/helper-fields'
import { formatDate } from '@/lib/format'
import { ActionForm } from './action-form'
import { Checkbox, TextArea, TextField } from './form-fields'

type Day = { id: string; day_date: string; title: string }

export function HelperForm({ helper, portraits }: {
  helper?: Helper; portraits: { id: string; original_name: string }[]
}) {
  return <ActionForm action={saveHelper.bind(null, helper?.id ?? null)} submit={helper ? 'Profil speichern' : 'Helferprofil anlegen'}>
    <label className="field">Name<TextField name="name" required maxLength={120} defaultValue={helper?.name} /></label>
    <label className="field">Profilbild
      <select name="portrait" defaultValue={helper?.portrait_id ?? ''}>
        <option value="">Ohne Bild</option>
        {helper?.portrait_id && !portraits.some(({ id }) => id === helper.portrait_id) && <option value={helper.portrait_id}>Aktuelles Profilbild</option>}
        {portraits.map((image) => <option key={image.id} value={image.id}>{image.original_name}</option>)}
      </select>
    </label>
    <label className="field">Kontaktdaten<TextArea name="contact" maxLength={500} defaultValue={helper?.contact} rows={2} /></label>
    <label className="field">Tätigkeiten<TextArea name="skills" maxLength={1000} defaultValue={helper?.skills} rows={2} /></label>
    <label className="field">Notizen<TextArea name="notes" maxLength={3000} defaultValue={helper?.notes} rows={3} /></label>
  </ActionForm>
}

export function WorkForm({ helpers, days, day, helper, entry }: {
  helpers: Pick<Helper, 'id' | 'name'>[]; days: Day[]; day?: string; helper?: string; entry?: HelperWorkRow
}) {
  return <ActionForm action={saveHelperWork.bind(null, entry?.id ?? null)} submit={entry ? 'Arbeitszeit speichern' : 'Arbeitszeit erfassen'}>
    {entry ? <>
      <input type="hidden" name="helper" value={entry.helper_id} />
      <input type="hidden" name="day" value={entry.day_id} />
    </> : <>
      <label className="field">Helfer
        <select name="helper" required defaultValue={helper ?? ''}>
          <option value="">Helfer auswählen</option>
          {helpers.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}
        </select>
      </label>
      <label className="field">Bautag
        <select name="day" required defaultValue={day ?? ''}>
          <option value="">Bautag auswählen</option>
          {days.map((item) => <option value={item.id} key={item.id}>{formatDate(item.day_date)} · {item.title}</option>)}
        </select>
      </label>
    </>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">Stunden<TextField name="hours" type="number" min={0} max={24} step={1} defaultValue={entry ? Math.floor(entry.minutes / 60) : ''} /></label>
      <label className="field">Minuten<TextField name="mins" type="number" min={0} max={59} step={1} defaultValue={entry ? entry.minutes % 60 : ''} /></label>
    </div>
    <label className="field">Tätigkeit für diesen Bautag<TextArea name="activity" maxLength={1000} defaultValue={entry?.activity} rows={2} /></label>
  </ActionForm>
}

export function RemoveWork({ id }: { id: string }) {
  return <ActionForm action={deleteHelperWork.bind(null, id)} submit="Arbeitszeit löschen" secondary>
    <label className="check-field"><Checkbox name="confirm" required /><span>Diese Stundenbuchung löschen.</span></label>
  </ActionForm>
}
