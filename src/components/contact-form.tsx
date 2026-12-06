import { saveContact } from '@/app/actions/contacts'
import { contactFields, type ContactFields, type Contact } from '@/lib/contact-fields'
import { ActionForm } from './action-form'
import { TextArea, TextField } from './form-fields'

export function ContactForm({ contact }: { contact?: Contact }) {
  return <ActionForm action={saveContact.bind(null, contact?.id ?? null)} submit={contact ? 'Kontakt speichern' : 'Kontakt anlegen'}>
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.entries(contactFields).map(([field, spec]) => {
        const key = field as keyof ContactFields
        return <label className={spec.limit >= 700 && key !== 'website' ? 'field sm:col-span-2' : 'field'} key={field}>{spec.label}
          {key === 'notes' || key === 'address'
            ? <TextArea name={key} maxLength={spec.limit} defaultValue={contact?.[key]} rows={3} />
            : <TextField name={key} required={key === 'company'} maxLength={spec.limit} defaultValue={contact?.[key]}
              type={key === 'email' ? 'email' : key === 'website' ? 'url' : key === 'phone' || key === 'mobile' ? 'tel' : 'text'} />}
        </label>
      })}
    </div>
  </ActionForm>
}
