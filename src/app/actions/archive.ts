'use server'

import { createHash, randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { archiveDefaults, type ArchiveSettings } from '@/lib/archive-fields'
import { archiveDigestPattern, hashStoredObject, originalLocation, restoreBucket, restoreLocation } from '@/lib/archive-storage'
import { guestPreviews, isPrivateGuestAttachment, pathForGuestAsset } from '@/lib/guest-media-fields'
import { isUuid } from '@/lib/journal'
import { previewsBucket } from '@/lib/media-fields'
import { requireProjectAdmin } from '@/lib/project'
import { supabaseConfig } from '@/lib/supabase/config'
import { storageService } from '@/lib/supabase/storage-service'
import type { FormState } from '@/lib/form-state'

export type PairingState = FormState & { token?: string }

function refresh() {
  revalidatePath('/admin/icloud')
  revalidatePath('/admin/medien')
}

export async function registerArchiveClient(_: PairingState, fields: FormData): Promise<PairingState> {
  const { client, projectId } = await requireProjectAdmin()
  const name = fields.get('name')
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) return { error: 'Gib einen Namen für diesen Mac ein.' }
  const token = randomBytes(32).toString('base64url')
  const { error } = await client.from('archive_clients').insert({
    project_id: projectId, name: name.trim(), secret_hash: '\\x' + createHash('sha256').update(token).digest('hex'),
  })
  if (error) return { error: 'Der Archivclient konnte nicht eingerichtet werden.' }
  refresh()
  return { token, success: 'Mac-Zugang erstellt. Übertrage das Token direkt in die Mac-App.' }
}

export async function revokeArchiveClient(id: string, _: FormState, fields: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || fields.get('confirm') !== 'on') return { error: 'Bestätige den Widerruf.' }
  const { data, error } = await client.from('archive_clients').update({ revoked_at: new Date().toISOString() })
    .eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Zugang konnte nicht widerrufen werden.' }
  refresh()
  return { success: 'Mac-Zugang widerrufen.' }
}

export async function saveArchiveSettings(_: FormState, fields: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const keys = Object.keys(archiveDefaults) as (keyof Omit<ArchiveSettings, 'project_id'>)[]
  const values = Object.fromEntries(keys.map((key) => {
    const input = fields.get(key)
    return [key, typeof input === 'string' && /^\d{1,5}$/.test(input) ? Number(input) : NaN]
  })) as Omit<ArchiveSettings, 'project_id'>
  if (keys.some((key) => !Number.isInteger(values[key]))) return { error: 'Gib für jedes Limit eine ganze Zahl ein.' }
  const { error } = await client.from('archive_settings').upsert({ project_id: projectId, ...values })
  if (error) return { error: 'Prüfe, ob die Limits im angegebenen Bereich liegen.' }
  refresh()
  return { success: 'Speicher- und Archivindstellungen gespeichert.' }
}

export async function confirmCloudCopy(id: string, _: FormState, fields: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const hash = fields.get('sha256')
  if (!isUuid(id) || typeof hash !== 'string' || !archiveDigestPattern.test(hash.trim().toLowerCase()) ||
    fields.get('confirmed') !== 'on') {
    return { error: 'Bestätige den Abruf aus iCloud Drive und gib dessen SHA-256-Prüfsumme ein.' }
  }
  const { data, error } = await client.rpc('confirm_archive_copy', { p_project: projectId, p_id: id, p_sha: hash.trim().toLowerCase() })
  if (error || !data) return { error: 'Die Prüfsumme stimmt nicht mit dem Original überein oder der Dateistand hat sich geändert.' }
  refresh()
  return { success: 'iCloud-Kopie bestätigt. Die Sicherheitsfrist läuft ab jetzt.' }
}

export async function retryArchiveFile(id: string): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id)) return { error: 'Ungültige Archiv-ID.' }
  const { data, error } = await client.rpc('archive_admin_retry', { p_project: projectId, p_id: id })
  if (error || !data) return { error: 'Der Archivauftrag konnte nicht neu eingereiht werden.' }
  refresh()
  return { success: 'Datei erneut in die Warteschlange aufgenommen.' }
}

export async function removeOnlineOriginal(id: string, _: FormState, fields: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const service = storageService()
  if (!isUuid(id) || !service || fields.get('confirmed') !== 'on') return { error: 'Bestätige die Bereinigung des Online-Originals.' }
  const { data: job } = await client.rpc('archive_begin_maintenance', {
    p_project: projectId, p_id: id, p_operation: 'remove',
  }).maybeSingle()
  if (!job) return { error: 'Die Sicherheitsfrist läuft, der Archivnachweis fehlt oder ein anderer Vorgang ist aktiv.' }

  const finalize = (result: 'online' | 'archive_only') => service.rpc('archive_finish_maintenance', {
    p_project: projectId, p_id: id, p_operation: job.operation, p_result: result,
  })
  let removed = false
  try {
    let preview: { bucket: string; key: string } | null = null
    if (job.source_kind === 'photo') {
      const row = await client.from('project_media').select('status').eq('id', job.source_id).eq('project_id', projectId).maybeSingle()
      if (row.error || !row.data || row.data.status === 'pending') throw new Error('Photo unavailable')
      if (row.data.status === 'ready') {
        preview = { bucket: previewsBucket, key: `${projectId}/${job.source_id}/preview.${job.original_mime.startsWith('video/') ? 'mp4' : 'webp'}` }
      }
    } else if (job.source_kind === 'guest' && !isPrivateGuestAttachment(job.original_mime)) {
      preview = { bucket: guestPreviews, key: pathForGuestAsset(projectId, job.source_id, 'preview') }
    }
    if (preview && !(await service.storage.from(preview.bucket).exists(preview.key)).data) throw new Error('Preview unavailable')

    const source = originalLocation(projectId, job.source_kind, job.source_id)
    const bucket = service.storage.from(source.bucket)
    const object = await bucket.exists(source.key)
    if (object.data) {
      const link = await bucket.createSignedUrl(source.key, 60)
      if (!link.data || await hashStoredObject(link.data.signedUrl, job.original_bytes) !== job.sha256) throw new Error('Source integrity failed')
      const result = await bucket.remove([source.key])
      if (result.error) {
        // On an ambiguous response keep the job in maintenance. Retry rechecks the object.
        return { error: 'Die Löschung konnte nicht sicher bestätigt werden. Wiederhole die Prüfung nach fünf Minuten.' }
      }
    }
    removed = true
    if (!(await finalize('archive_only')).data) return { error: 'Der Speicherstatus muss beim nächsten Bereinigungsversuch abgeglichen werden.' }
  } catch {
    if (!removed) {
      // Only reset to online if the original still exists.
      const source = originalLocation(projectId, job.source_kind, job.source_id)
      const found = await service.storage.from(source.bucket).exists(source.key).catch(() => null)
      if (found?.data) await finalize('online')
    }
    refresh()
    return { error: 'Original oder Vorschau konnten nicht eindeutig geprüft werden. Der Speicherstatus muss überprüft werden.' }
  }
  refresh()
  return { success: 'Das geprüfte Online-Original wurde bereinigt. Die Archivkopie und etwaige Web-Vorschauen bleiben verfügbar.' }
}

export async function startArchiveRestore(id: string, bytes: number, mime: string) {
  const { client, projectId } = await requireProjectAdmin()
  const service = storageService()
  if (!isUuid(id) || !service) return { error: 'Die Wiederherstellung ist nicht eingerichtet.' }
  const row = await client.from('archive_assets').select('original_bytes, original_mime, storage_state')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (!row.data || row.data.original_bytes !== bytes || row.data.original_mime !== mime || row.data.storage_state === 'online') {
    return { error: 'Wähle die unveränderte Originaldatei aus dem Archiv.' }
  }
  const { data: job } = await client.rpc('archive_begin_maintenance', {
    p_project: projectId, p_id: id, p_operation: 'restore',
  }).maybeSingle()
  if (!job) return { error: 'Eine Wiederherstellung ist für diesen Stand nicht möglich.' }
  const bucket = service.storage.from(restoreBucket)
  const path = restoreLocation(projectId, id, job.operation)
  try {
    if ((await bucket.exists(path)).data) return { operation: job.operation, existing: true }
    if (Date.parse(job.lease_ends) - Date.now() < 135 * 60 * 1000) {
      return { error: 'Das Zeitfenster für den Upload ist abgelaufen. Starte die Wiederherstellung später neu.' }
    }
    const { data, error } = await bucket.createSignedUploadUrl(path, { upsert: false })
    if (!data || error) return { error: 'Der Upload aus dem Archiv konnte nicht vorbereitet werden.' }
    return { operation: job.operation, url: data.signedUrl, apiKey: supabaseConfig()?.key }
  } catch { return { error: 'Der Speicher für die Wiederherstellung ist vorübergehend nicht erreichbar.' } }
}

export async function finishArchiveRestore(id: string, operation: string): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const service = storageService()
  if (!isUuid(id) || !isUuid(operation) || !service) return { error: 'Ungültiger Wiederherstellungsvorgang.' }
  const { data: job } = await client.rpc('archive_get_restore', {
    p_project: projectId, p_id: id, p_operation: operation,
  }).maybeSingle()
  if (!job) return { error: 'Die Wiederherstellungsberechtigung ist abgelaufen.' }

  const temp = service.storage.from(restoreBucket)
  const tempPath = restoreLocation(projectId, id, operation)
  try {
    const signed = await temp.createSignedUrl(tempPath, 60)
    if (!signed.data) return { error: 'Die ausgewählte Datei ist im Wiederherstellungsspeicher noch nicht angekommen.' }
    if (await hashStoredObject(signed.data.signedUrl, job.original_bytes) !== job.sha256) {
      await temp.remove([tempPath])
      return { error: 'Die Prüfsumme stimmt nicht überein. Das Original wurde nicht ersetzt.' }
    }
    const original = originalLocation(projectId, job.source_kind, job.source_id)
    const bucket = service.storage.from(original.bucket)
    const existing = await bucket.exists(original.key)
    if (!existing.data) {
      const copied = await temp.copy(tempPath, original.key, { destinationBucket: original.bucket })
      if (copied.error && !(await bucket.exists(original.key)).data) return { error: 'Das Original konnte noch nicht zurückkopiert werden.' }
    }

    const readBack = await bucket.createSignedUrl(original.key, 60)
    if (!readBack.data || await hashStoredObject(readBack.data.signedUrl, job.original_bytes) !== job.sha256) {
      return { error: 'Das zurückkopierte Original konnte nicht verifiziert werden.' }
    }
    const result = await service.rpc('archive_finish_maintenance', {
      p_project: projectId, p_id: id, p_operation: operation, p_result: 'online',
    })
    if (!result.data) return { error: 'Der Status konnte noch nicht aktualisiert werden. Wiederhole die Prüfung.' }
  } catch { return { error: 'Die Wiederherstellung wurde unterbrochen. Versuche es mit derselben Datei erneut.' } }
  refresh()
  return { success: 'Original wieder online und per SHA-256 verifiziert.' }
}

export async function cleanExpiredArchiveUploads(): Promise<FormState> {
  const { projectId } = await requireProjectAdmin()
  const service = storageService()
  if (!service) return { error: 'Die Bereinigung ist nicht eingerichtet.' }
  const result = await service.rpc('expired_admin_uploads', { p_project: projectId })
  if (result.error || !result.data) return { error: 'Abgelaufene Uploads konnten nicht ermittelt werden.' }
  let cleared = 0
  for (const row of result.data) {
    const source = row.kind === 'restore' && row.operation
      ? { bucket: restoreBucket, key: restoreLocation(projectId, row.id, row.operation) }
      : row.kind !== 'restore' ? originalLocation(projectId, row.kind, row.id) : null
    if (!source) continue
    const removed = await service.storage.from(source.bucket).remove([source.key])
    if (removed.error) continue
    if (row.kind === 'photo') {
      const previews = await service.storage.from(previewsBucket).remove([
        `${projectId}/${row.id}/preview.webp`, `${projectId}/${row.id}/preview.mp4`,
      ])
      if (previews.error) continue
    }
    const finished = await service.rpc('finish_expired_admin_upload', {
      p_project: projectId, p_kind: row.kind, p_asset: row.id, p_operation: row.operation,
    })
    if (finished.data) cleared++
  }
  refresh()
  revalidatePath('/admin/medien')
  return cleared === result.data.length ? { success: `${cleared} abgelaufene Uploads bereinigt.` }
    : { error: `${cleared} Uploads bereinigt. Für die übrigen kannst du den Vorgang wiederholen.` }
}
