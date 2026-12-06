'use server'

import { createHash } from 'node:crypto'
import { storageService } from '@/lib/supabase/storage-service'
import { revalidatePath } from 'next/cache'
import sharp from 'sharp'
import { audioTypes, documentBucket, documentLimit, documentPath, documentTypes, type DocumentMime, type DocumentOwner } from '@/lib/document-fields'
import { isUuid } from '@/lib/journal'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'
import { supabaseConfig } from '@/lib/supabase/config'

function refresh(contact: string | null, position: string | null, meeting: string | null) {
  if (contact) revalidatePath(`/admin/kontakte/${contact}`)
  if (meeting) revalidatePath(`/admin/besprechungen/${meeting}`)
  if (position) revalidatePath(`/admin/budget/${position}`)
}

export async function beginDocument(owner: DocumentOwner, id: string, file: { name: string; mime: string; size: number }) {
  const { client, projectId } = await requireProjectAdmin()
  if (!owner || !isUuid(owner.id) || !isUuid(id) || !['contact', 'position', 'meeting'].includes(owner.kind) ||
      (owner.entry !== undefined && (owner.kind !== 'position' || !isUuid(owner.entry))) ||
      !file || typeof file.name !== 'string' || file.name.length > 200 || !file.name.trim() ||
      !(owner.kind === 'meeting' ? [...documentTypes, ...audioTypes] : [...documentTypes]).includes(file.mime as DocumentMime) || !Number.isInteger(file.size) || file.size < 1 || file.size > documentLimit) {
    return { error: 'Wähle ein PDF, JPEG oder PNG bis 12 MiB.' }
  }

  const fields = {
    contact_id: owner.kind === 'contact' ? owner.id : null,
    position_id: owner.kind === 'position' ? owner.id : null,
    entry_id: owner.entry ?? null,
    meeting_id: owner.kind === 'meeting' ? owner.id : null,
  }
  const existing = await client.from('project_documents').select('contact_id, position_id, entry_id, meeting_id, bytes, mime, state, created_at')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (existing.error) return { error: 'Der Upload konnte nicht vorbereitet werden.' }
  if (existing.data) {
    const row = existing.data
    if (row.contact_id !== fields.contact_id || row.position_id !== fields.position_id || row.entry_id !== fields.entry_id
      || row.meeting_id !== fields.meeting_id || row.bytes !== file.size || row.mime !== file.mime) return { error: 'Wähle die Datei erneut aus.' }
    if (row.state === 'ready') return { saved: true }
    if (Date.parse(row.created_at) < Date.now() - 45 * 60 * 1000) return { error: 'Diese Upload-Reservierung ist abgelaufen. Wähle die Datei neu aus.' }
  } else {
    const { error } = await client.from('project_documents').insert({
      ...fields, id, project_id: projectId, original_name: file.name.trim(), mime: file.mime as DocumentMime, bytes: file.size,
    })
    if (error) return { error: 'Das Dokument konnte nicht zugeordnet werden.' }
  }

  const bucket = client.storage.from(documentBucket)
  const path = documentPath(projectId, id)
  const check = await bucket.exists(path)
  if (check.data) return { processExisting: true }
  const { data } = await bucket.createSignedUploadUrl(path, { upsert: false })
  return data ? { url: data.signedUrl, apiKey: supabaseConfig()?.key } : { error: 'Der Upload konnte nicht vorbereitet werden.' }
}

export async function registerDocument(id: string): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id)) return { error: 'Ungültiges Dokument.' }
  const { data: row } = await client.from('project_documents').select('bytes, mime, state, contact_id, position_id, meeting_id, created_at')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (!row) return { error: 'Das Dokument ist nicht vorhanden.' }
  if (row.state === 'ready') return { success: 'Dokument gespeichert.' }

  if (Date.parse(row.created_at) < Date.now() - 175 * 60 * 1000) return { error: 'Diese Upload-Reservierung ist abgelaufen. Wähle die Datei neu aus.' }
  const { data: file } = await client.storage.from(documentBucket).download(documentPath(projectId, id))
  if (!file || file.size !== row.bytes) return { error: 'Der Upload war unvollständig. Wähle die Datei erneut aus.' }
  const source = Buffer.from(await file.arrayBuffer())
  let valid: boolean
  if (row.mime === 'application/pdf') {
    valid = source.subarray(0, 8).toString('ascii').match(/^%PDF-[12]\.\d$/) !== null &&
      source.subarray(-4096).includes(Buffer.from('%%EOF'))
  } else if (row.mime.startsWith('audio/')) {
    const header = source.subarray(0, 12)
    if (row.mime === 'audio/mp4') valid = header.toString('ascii', 4, 8) === 'ftyp'
    else if (row.mime === 'audio/webm') valid = header.length >= 4 && header.readUInt32BE(0) === 0x1a45dfa3
    else if (row.mime === 'audio/ogg') valid = header.toString('ascii', 0, 4) === 'OggS'
    else valid = header.length >= 3 && (header.toString('ascii', 0, 3) === 'ID3' || (header[0] === 255 && (header[1] & 224) === 224))
  } else {
    const format = row.mime === 'image/png' ? 'png' : 'jpeg'
    valid = await sharp(source, { limitInputPixels: 60_000_000 }).metadata().then((info) => info.format === format).catch(() => false)
  }
  if (!valid) return { error: 'Der Dateiinhalt stimmt nicht mit dem gewählten Dateityp überein.' }
  const { data, error } = await client.from('project_documents').update({ state: 'ready' })
    .eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Die Dokumentprüfung konnte nicht abgeschlossen werden.' }
  await storageService()?.rpc('record_archive_checksum', {
    p_project: projectId, p_kind: 'document', p_source: id, p_sha: createHash('sha256').update(source).digest('hex'),
  })
  refresh(row.contact_id, row.position_id, row.meeting_id)
  return { success: 'Dokument gespeichert.' }
}

export async function removeDocument(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const result = await client.from('project_documents').select('contact_id, position_id, meeting_id')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (!result.data) return { error: 'Das Dokument wurde nicht gefunden.' }
  const removed = await client.storage.from(documentBucket).remove([documentPath(projectId, id)])
  if (removed.error) return { error: 'Die Datei konnte nicht gelöscht werden. Versuche es erneut.' }
  const { data, error } = await client.from('project_documents').delete()
    .eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Dateieintrag konnte nicht entfernt werden.' }
  refresh(result.data.contact_id, result.data.position_id, result.data.meeting_id)
  return { success: 'Dokument gelöscht.' }
}
