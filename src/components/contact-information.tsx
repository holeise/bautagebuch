import { deleteContactInformation, saveContactInformation } from '@/app/actions/contacts'
import { informationKinds, type ContactInformation } from '@/lib/contact-fields'
import { formatDate } from '@/lib/format'
import { ActionForm } from './action-form'
import { Checkbox, TextArea, TextField } from './form-fields'

function InformationForm({ contact, entry }: { contact: string; entry?: ContactInformation }) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  return <ActionForm action={saveContactInformation.bind(null, contact, entry?.id ?? null)} submit="Information speichern">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="field">Datum<TextField name="entry_date" type="date" required min="1900-01-01" max="2200-12-31" defaultValue={entry?.entry_date ?? today} /></label>
      <label className="field">Art der Information<select name="kind" defaultValue={entry?.kind ?? ''}>
        {Object.entries(informationKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <label className="field">Titel (optional)<TextField name="title" maxLength={160} defaultValue={entry?.title} /></label>
    <label className="field">Freitext<TextArea name="body" required rows={4} maxLength={6000} defaultValue={entry?.body} /></label>
  </ActionForm>
}

export function ContactInformationList({ contact, entries }: { contact: string; entries: ContactInformation[] | null }) {
  return <section className="form-panel section-stack">
    <h2>Notizen &amp; Informationen</h2>
    <details className="panel px-3 pb-2">
      <summary>Information hinzufügen</summary>
      <InformationForm contact={contact} />
    </details>
    {entries === null ? <p className="notice notice-error" role="alert">Die Kontakthistorie konnte nicht geladen werden.</p> :
      entries.length === 0 ? <p>Es wurden noch keine Informationen hinzugefügt.</p> :
      <ol className="section-stack">{entries.map((entry) => <li key={entry.id} className="panel section-stack p-3 break-words">
        <article className="space-y-2">
          <p className="text-sm text-muted"><time dateTime={entry.entry_date}>{formatDate(entry.entry_date)}</time>
            {entry.kind && ' · ' + informationKinds[entry.kind]}</p>
          {entry.title && <h3>{entry.title}</h3>}
          <p className="whitespace-pre-wrap">{entry.body}</p>
        </article>
        <div className="flex flex-col gap-2">
          <details>
            <summary>Information bearbeiten</summary>
            <InformationForm contact={contact} entry={entry} />
          </details>
          <details>
            <summary>Information löschen</summary>
            <ActionForm action={deleteContactInformation.bind(null, contact, entry.id)} submit="Information endgültig löschen" secondary>
              <label className="check-field"><Checkbox name="confirm" required /><span>Diesen Eintrag dauerhaft löschen.</span></label>
            </ActionForm>
          </details>
        </div>
      </li>)}</ol>}
  </section>
}
