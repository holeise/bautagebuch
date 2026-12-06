import { removeDocument } from '@/app/actions/documents'
import type { DocumentOwner, ProjectDocument } from '@/lib/document-fields'
import { ActionForm } from './action-form'
import { DocumentUpload } from './document-upload'
import { Checkbox } from './form-fields'

export function DocumentList({ files, owner }: { files: (Pick<ProjectDocument, 'id' | 'original_name' | 'state'> & { mime?: ProjectDocument['mime'] })[]; owner: DocumentOwner }) {
  return <div className="section-stack">
    <DocumentUpload owner={owner} />
    {files.length ? <ul className="section-stack">
      {files.map((file) => <li className="panel p-3 break-words" key={file.id}>
        {file.state === 'ready'
          ? <a href={`/admin/dokumente/${file.id}`} className="text-link">Original laden · {file.original_name}</a>
          : <p>{file.original_name} · noch nicht geprüft</p>}
        {file.state === 'ready' && 'mime' in file && typeof file.mime === 'string' && file.mime.startsWith('audio/') &&
          <audio src={`/admin/dokumente/${file.id}?ansicht=1`} controls preload="none" aria-label={file.original_name} />}
        <details>
          <summary className="cursor-pointer min-h-11">Dokument löschen</summary>
          <ActionForm action={removeDocument.bind(null, file.id)} submit="Dokument löschen" secondary>
            <label className="check-field"><Checkbox name="confirm" required /><span>Diese Datei dauerhaft entfernen.</span></label>
          </ActionForm>
        </details>
      </li>)}
    </ul> : <p>Es wurden noch keine Dokumente hinzugefügt.</p>}
  </div>
}
