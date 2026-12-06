import { saveHelper } from '@/app/actions/helpers'
import type { Helper } from '@/lib/helper-fields'
import { ActionForm } from './action-form'
import { Checkbox, TextArea, TextField } from './form-fields'

export function HelperForm({ helper, portraits }: {
  helper?: Helper; portraits: { id: string; original_name: string }[]
}) {
  return <ActionForm action={saveHelper.bind(null, helper?.id ?? null)} submit={helper ? 'Profil speichern' : 'Helferprofil anlegen'}>
    <label className="field">Name<TextField name="name" required maxLength={120} defaultValue={helper?.name} /></label>
    {helper && typeof helper.is_active === 'boolean' && <>
      <input type="hidden" name="active_setting" value="1" />
      <label className="check-field"><Checkbox name="active" defaultChecked={helper.is_active} /><span>Aktiv für neue Bautage</span></label>
    </>}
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
