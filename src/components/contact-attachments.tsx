import Link from 'next/link'
import { linkContactFile, unlinkContactFile } from '@/app/actions/contacts'
import { removeDocument } from '@/app/actions/documents'
import type { ArchiveStorage } from '@/lib/archive-fields'
import type { ContactAttachment } from '@/lib/document-fields'
import { ActionForm } from './action-form'
import { DocumentUpload } from './document-upload'
import { Checkbox } from './form-fields'

export function ContactAttachments({ contact, files, available, search, archive }: {
  contact: string; files: ContactAttachment[] | null; available: { id: string; original_name: string }[] | null
  search: string; archive: Map<string, ArchiveStorage>
}) {
  const linked = new Set(files?.map(({ id }) => id))
  const choices = available?.filter(({ id }) => !linked.has(id))
  return <section className="form-panel section-stack" id="anhaenge">
    <h2>Dokumente &amp; Anhänge</h2>
    <details className="panel px-3 pb-2">
      <summary>Dateien hinzufügen</summary>
      <DocumentUpload owner={{ kind: 'contact', id: contact }} />
    </details>
    <details className="panel px-3 pb-2" open={search ? true : undefined}>
      <summary>Vorhandene Datei zuordnen</summary>
      <div className="section-stack">
        <form method="get" action={`/admin/kontakte/${contact}#anhaenge`} className="section-stack">
          <label className="field">Dateiname suchen<input type="search" name="dateisuche" maxLength={120} defaultValue={search} /></label>
          <button type="submit" className="button button-secondary">Dateien suchen</button>
        </form>
        {choices?.length ? <ActionForm action={linkContactFile.bind(null, contact)} submit="Datei zuordnen" secondary>
          <label className="field">Vorhandene Datei<select name="document" required defaultValue="">
            <option value="">Datei auswählen</option>
            {choices.map((file) => <option key={file.id} value={file.id}>{file.original_name}</option>)}
          </select></label>
        </ActionForm> : <p>{choices ? 'Keine passenden weiteren Dateien gefunden.' : 'Vorhandene Dateien konnten nicht geladen werden.'}</p>}
      </div>
    </details>
    {files === null ? <p className="notice notice-error" role="alert">Die Anhänge konnten nicht geladen werden.</p> :
      files.length === 0 ? <p>Es wurden noch keine Anhänge hinzugefügt.</p> :
      <ul className="section-stack">{files.map((file) => {
        const url = `/admin/dokumente/${file.id}?kontakt=1`
        const state = archive.get(file.id)
        return <li className="panel section-stack p-3 break-words" key={file.id}>
          <strong>{file.original_name}</strong>
          {file.state !== 'ready' ? <p>Noch nicht geprüft</p> : state && state !== 'online'
            ? <Link className="text-link" href="/admin/icloud">Original aus dem iCloud-Archiv wiederherstellen</Link>
            : <div className="flex flex-wrap gap-2">
              <a className="button button-secondary" href={url + '&ansicht=1'} target="_blank" rel="noreferrer">Öffnen</a>
              <a className="button button-secondary" href={url}>Herunterladen</a>
            </div>}
          {file.state === 'ready' && <details>
            <summary>Von Karteikarte entfernen</summary>
            <ActionForm action={unlinkContactFile.bind(null, contact, file.id)} submit="Anhang entfernen" secondary>
              <label className="check-field"><Checkbox name="confirm" required /><span>Diese Zuordnung entfernen. Das Original bleibt erhalten.</span></label>
            </ActionForm>
          </details>}
          {file.owned && <details>
            <summary>Original löschen</summary>
            <ActionForm action={removeDocument.bind(null, file.id)} submit="Original endgültig löschen" secondary>
              <label className="check-field"><Checkbox name="confirm" required /><span>Dieses Dokument dauerhaft entfernen.</span></label>
            </ActionForm>
          </details>}
        </li>
      })}</ul>}
  </section>
}
