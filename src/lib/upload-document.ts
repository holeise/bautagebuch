import { beginDocument, registerDocument } from '@/app/actions/documents'
import { uploadDirect } from './direct-upload'
import type { FormState } from './form-state'
import { documentLimit, type DocumentOwner } from './document-fields'

export async function uploadDocument(owner: DocumentOwner, id: string, file: File, progress: (value: number) => void): Promise<FormState & { reused?: boolean }> {
  const extensions: Record<string, string> = {
    pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', txt: 'text/plain',
  }
  const supplied = file.type.split(';')[0]
  const mime = supplied && supplied !== 'application/octet-stream' ? supplied : extensions[file.name.toLowerCase().split('.').at(-1) ?? ''] ?? ''
  if (file.size > documentLimit || !file.size) return { error: 'Wähle eine Datei zwischen 1 Byte und 12 MiB.' }
  let sha: string | undefined
  if (owner.kind === 'contact' && globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    sha = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  const start = await beginDocument(owner, id, { name: file.name, size: file.size, mime, sha })
  if (start.error) return { error: start.error }
  if (start.url && !await uploadDirect(start.url, file, mime, progress, start.apiKey)) {
    return { error: 'Der Upload wurde unterbrochen. Versuche es erneut.' }
  }
  if (start.reused) return { success: 'Vorhandenes Dokument zugeordnet.', reused: true }
  return start.saved ? { success: 'Dokument gespeichert.' } : registerDocument(id)
}
