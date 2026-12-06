import { beginDocument, registerDocument } from '@/app/actions/documents'
import { uploadDirect } from './direct-upload'
import type { DocumentOwner } from './document-fields'

export async function uploadDocument(owner: DocumentOwner, id: string, file: File, progress: (value: number) => void) {
  const mime = file.type.split(';')[0] || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '')
  const start = await beginDocument(owner, id, { name: file.name, size: file.size, mime })
  if (start.error) return { error: start.error }
  if (start.url && !await uploadDirect(start.url, file, mime, progress, start.apiKey)) {
    return { error: 'Der Upload wurde unterbrochen. Versuche es erneut.' }
  }
  return start.saved ? { success: 'Dokument gespeichert.' } : registerDocument(id)
}
