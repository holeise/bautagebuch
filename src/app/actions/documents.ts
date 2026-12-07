'use server'

import { createHash } from 'node:crypto'
import { storageService } from '@/lib/supabase/storage-service'
import { revalidatePath } from 'next/cache'
import sharp from 'sharp'
import { audioTypes, contactDocumentTypes, documentBucket, documentLimit, documentPath, documentTypes, type DocumentMime, type DocumentOwner } from '@/lib/document-fields'
import { isUuid } from '@/lib/journal'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'
import { matchesAudioHeader, matchesPdf } from '@/lib/private-attachment'
import { supabaseConfig } from '@/lib/supabase/config'

function refresh(contact: string | null, position: string | null, meeting: string | null) {
  if (contact) revalidatePath(`/admin/kontakte/${contact}`)
  if (meeting) revalidatePath(`/admin/besprechungen/${meeting}`)
  if (position) revalidatePath(`/admin/budget/${position}`)
}

export async function beginDocument(owner: DocumentOwner, id: string, file: { name: string; mime: string; size: number; sha?: string }) {
  const { client, projectId } = await requireProjectAdmin()
  const allowed: readonly string[] = owner?.kind === 'meeting' ? [...documentTypes, ...audioTypes]
    : owner?.kind === 'contact' ? contactDocumentTypes : documentTypes
  if (!owner || !isUuid(owner.id) || !isUuid(id) || !['contact', 'position', 'meeting'].includes(owner.kind) ||
      (owner.entry !== undefined && (owner.kind !== 'position' || !isUuid(owner.entry))) ||
      !file || typeof file.name !== 'string' || file.name.length > 200 || !file.name.trim() ||
      !allowed.includes(file.mime) || !Number.isInteger(file.size) || file.size < 1 || file.size > documentLimit) {
    return { error: 'Wähle ein unterstütztes Dokument bis 12 MiB.' }
  }
  const sha = owner.kind === 'contact' && typeof file.sha === 'string' && /^[a-f0-9]{64}$/.test(file.sha) ? file.sha : null
  if (owner.kind === 'contact' && !sha) return { error: 'Die Datei konnte nicht geprüft werden. Wähle sie in einem aktuellen Browser erneut aus.' }
  async function reuseContactDocument() {
    const result = await client.rpc('attach_contact_document', {
      p_project: projectId, p_contact: owner.id, p_document: null, p_sha: sha, p_size: file.size,
    })
    if (result.data) refresh(owner.id, null, null)
    return result
  }
  if (sha) {
    const existing = await reuseContactDocument()
    if (existing.error) return { error: 'Vorhandene Dateien konnten nicht geprüft werden. Prüfe das Kontakt-SQL-Upgrade.' }
    if (existing.data) return { saved: true, reused: true }
  }

  const fields = {
    contact_id: owner.kind === 'contact' ? owner.id : null,
    position_id: owner.kind === 'position' ? owner.id : null,
    entry_id: owner.entry ?? null,
    meeting_id: owner.kind === 'meeting' ? owner.id : null,
  }
  const existing = await client.from('project_documents').select('*')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (existing.error) return { error: 'Der Upload konnte nicht vorbereitet werden.' }
  if (existing.data) {
    const row = existing.data
    if (row.contact_id !== fields.contact_id || row.position_id !== fields.position_id || row.entry_id !== fields.entry_id
      || row.meeting_id !== fields.meeting_id || row.bytes !== file.size || row.mime !== file.mime
      || (sha !== null && row.contact_sha256 !== sha) || row.removal_pending) return { error: 'Wähle die Datei erneut aus.' }
    if (row.state === 'ready') return { saved: true }
    if (Date.parse(row.created_at) < Date.now() - 45 * 60 * 1000) return { error: 'Diese Upload-Reservierung ist abgelaufen. Wähle die Datei neu aus.' }
  } else {
    const { error } = await client.from('project_documents').insert({
      ...fields, id, project_id: projectId, original_name: file.name.trim(), mime: file.mime as DocumentMime, bytes: file.size,
      ...(sha ? { contact_sha256: sha } : {}),
    })
    if (sha && error?.code === '23505') {
      if ((await reuseContactDocument()).data) return { saved: true, reused: true }
      return { error: 'Diese Datei wird bereits hochgeladen. Versuche es danach erneut.' }
    }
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
  const { data: row } = await client.from('project_documents').select('*')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (!row || row.removal_pending) return { error: 'Das Dokument ist nicht vorhanden.' }
  if (row.state === 'ready') return { success: 'Dokument gespeichert.' }

  if (Date.parse(row.created_at) < Date.now() - 175 * 60 * 1000) return { error: 'Diese Upload-Reservierung ist abgelaufen. Wähle die Datei neu aus.' }
  const { data: file } = await client.storage.from(documentBucket).download(documentPath(projectId, id))
  if (!file || file.size !== row.bytes) return { error: 'Der Upload war unvollständig. Wähle die Datei erneut aus.' }
  const source = Buffer.from(await file.arrayBuffer())
  const checksum = createHash('sha256').update(source).digest('hex')
  if (row.contact_sha256 && row.contact_sha256 !== checksum) return { error: 'Die Prüfsumme der Datei stimmt nicht überein.' }
  let valid: boolean
  if (row.mime === 'application/pdf') {
    valid = matchesPdf(source)
  } else if (row.mime.startsWith('audio/')) {
    valid = matchesAudioHeader(source, row.mime)
  } else if (row.mime === 'text/plain') {
    valid = false
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(source)
      valid = true
      for (const char of text) {
        if (char.charCodeAt(0) < 32 && char !== '\n' && char !== '\r' && char !== '\t') {
          valid = false
          break
        }
      }
    }
    catch { /* Invalid UTF-8. */ }
  } else {
    const format = row.mime === 'image/heic' || row.mime === 'image/heif' ? 'heif' : row.mime.split('/')[1]
    valid = await sharp(source, { limitInputPixels: 60_000_000 }).metadata().then((info) => info.format === format).catch(() => false)
  }
  if (!valid) return { error: 'Der Dateiinhalt stimmt nicht mit dem gewählten Dateityp überein.' }
  const { data, error } = await client.from('project_documents').update({ state: 'ready' })
    .eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Die Dokumentprüfung konnte nicht abgeschlossen werden.' }
  await storageService()?.rpc('record_archive_checksum', {
    p_project: projectId, p_kind: 'document', p_source: id, p_sha: checksum,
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
  if (result.data.meeting_id) {
    const background = await client.from('meetings').select('background_id').eq('id', result.data.meeting_id)
      .eq('project_id', projectId).maybeSingle()
    if (background.error) return { error: 'Die Zuordnung zur Besprechung konnte nicht geprüft werden.' }
    if (background.data?.background_id === id) return { error: 'Entferne zuerst den Hintergrund in der Besprechung und speichere die Änderung.' }
  }
  const args = { p_project: projectId, p_document: id, p_cancel: false }
  const claim = await client.rpc('prepare_unlinked_document_removal', args)
  // Older schemas cannot contain the new contact references.
  if (claim.error?.code !== 'PGRST202' && claim.data !== 'ready') {
    return { error: claim.data === 'linked' ? 'Entferne zuerst die Verknüpfungen zu anderen Karteikarten.' : 'Das Dokument konnte nicht zur Löschung vorbereitet werden.' }
  }
  const removed = await client.storage.from(documentBucket).remove([documentPath(projectId, id)])
  if (removed.error) {
    if (claim.data === 'ready') await client.rpc('prepare_unlinked_document_removal', { ...args, p_cancel: true })
    return { error: 'Die Datei konnte nicht gelöscht werden. Versuche es erneut.' }
  }
  const { data, error } = await client.from('project_documents').delete()
    .eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Dateieintrag konnte nicht entfernt werden.' }
  refresh(result.data.contact_id, result.data.position_id, result.data.meeting_id)
  return { success: 'Dokument gelöscht.' }
}
