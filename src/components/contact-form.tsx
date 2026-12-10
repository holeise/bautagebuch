import { saveContact } from '@/app/actions/contacts'
import { contactFields, standardContactCategories, type ContactFields, type Contact } from '@/lib/contact-fields'
import { ActionForm } from './action-form'
import { TextArea, TextField } from './form-fields'

export function ContactForm({ contact, categories = [] }: { contact?: Contact; categories?: string[] }) {
  const categoryList = 'contact-category-choices'
  const names = [...new Set([...standardContactCategories, ...categories])].sort((a, b) => a.localeCompare(b, 'de'))

  return <ActionForm action={saveContact.bind(null, contact?.id ?? null)} submit={contact ? 'Kontakt speichern' : 'Kontakt anlegen'}>
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.entries(contactFields).map(([field, spec]) => {
        const key = field as keyof ContactFields
        return <label className={spec.limit >= 700 && key !== 'website' ? 'field sm:col-span-2' : 'field'} key={field}>{spec.label}
          {key === 'notes' || key === 'address'
            ? <TextArea name={key} maxLength={spec.limit} defaultValue={contact?.[key]} rows={3} />
            : key === 'category' ? <>
              <input name={key} list={categoryList} maxLength={spec.limit} defaultValue={contact?.category} />
              <datalist id={categoryList}>{names.map((name) => <option value={name} key={name} />)}</datalist>
            </> : <TextField name={key} required={key === 'company'} maxLength={spec.limit} defaultValue={contact?.[key]}
              type={key === 'email' ? 'email' : key === 'website' ? 'url' : key === 'phone' || key === 'mobile' ? 'tel' : 'text'} />}
        </label>
      })}
    </div>
  </ActionForm>
}
