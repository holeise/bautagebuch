'use server'

import { randomUUID } from 'node:crypto'
import { getVisitor } from '@/lib/visitor'
import { supabaseConfig } from '@/lib/supabase/config'
import { isUuid } from '@/lib/journal'
import { makePhotoPreview } from '@/lib/media-processing'
import { makeVideoPreview, UnsupportedVideo, validatesAudioTrack } from '@/lib/video-processing'
import { matchesAudioHeader, matchesPdf } from '@/lib/private-attachment'
import { storageService } from '@/lib/supabase/storage-service'
import {
  guestOriginals, guestPreviews, guestTypes, isPrivateGuestAttachment, mediaSizeLimit, pathForGuestAsset,
  type GuestMime, type GuestPreviewMime, type GuestState,
} from '@/lib/guest-media-fields'
import type { PhotoType } from '@/lib/media-fields'

function validId(value: unknown): value is string {
  return typeof value === 'string' && isUuid(value)
}

export async function reserveGuestUpload(batch: string, id: string, file: { name: string; mime: string; size: number }) {
  const guest = await getVisitor()
  const service = storageService()
  if (!guest) return { error: 'Deine Einladung ist nicht mehr gültig.' }
  if (!service) return { error: 'Dateiuploads sind in dieser Umgebung noch nicht eingerichtet.' }
  if (!validId(batch) || !validId(id) || !file || typeof file.name !== 'string' || file.name.length > 200 ||
      !file.name.trim() || !guestTypes.includes(file.mime as GuestMime) ||
      !Number.isInteger(file.size) || file.size < 1 || file.size > mediaSizeLimit(file.mime as GuestMime)) {
    return { error: 'Wähle ein Foto, PDF oder Audio bis 12 MiB oder ein MP4/MOV bis 40 MiB.' }
  }

  const { data: row } = await service.rpc('reserve_guest_media', {
    p_secret: guest.secret, p_id: id, p_batch: batch, p_name: file.name, p_mime: file.mime as GuestMime, p_bytes: file.size,
  }).maybeSingle()
  if (!row) return { error: 'Das Uploadlimit ist erreicht oder die Reservierung ist abgelaufen.' }
  if (row.state === 'ready' || row.state === 'original_only') return { state: row.state }
  if (!row.may_sign) return { processExisting: true }

  const bucket = service.storage.from(guestOriginals)
  const path = pathForGuestAsset(row.project_id, id, 'original')
  const existing = await bucket.exists(path)
  if (existing.data) return { processExisting: true }
  const { data, error } = await bucket.createSignedUploadUrl(path, { upsert: false })
  if (!data || error) return { error: 'Der Direktupload konnte nicht vorbereitet werden. Versuche es erneut.' }
  return { url: data.signedUrl, apiKey: supabaseConfig()?.key }
}

export async function finishGuestUpload(batch: string, id: string) {
  const guest = await getVisitor()
  const service = storageService()
  if (!guest || !service || !validId(batch) || !validId(id)) return { error: 'Der Uploadzugang ist nicht verfügbar.' }
  const operation = randomUUID()
  const { data: row } = await service.rpc('claim_guest_media', {
    p_secret: guest.secret, p_id: id, p_batch: batch, p_operation: operation,
  }).maybeSingle()
  if (!row) return { error: 'Die Datei wird gerade geprüft oder ihre Reservierung ist abgelaufen.' }
  if (row.state === 'ready' || row.state === 'original_only') return { state: row.state }
  if (row.state !== 'reserved') return { error: 'Die Datei ist ungültig. Entferne sie und wähle eine andere Datei.' }

  async function complete(state: GuestState, mime: GuestPreviewMime | null = null, bytes: number | null = null) {
    const result = await service!.rpc('complete_guest_media', {
      p_secret: guest!.secret, p_id: id, p_operation: operation, p_state: state, p_mime: mime, p_bytes: bytes,
    })
    return result.data === true && !result.error
  }

  const original = await service.storage.from(guestOriginals).download(pathForGuestAsset(row.project_id, id, 'original'))
  if (original.error || !original.data) {
    await complete('reserved')
    return { error: 'Das Original ist noch nicht verfügbar. Wiederhole den Upload.' }
  }
  if (original.data.size !== row.original_bytes) {
    await complete('invalid')
    return { error: 'Die tatsächliche Dateigröße stimmt nicht überein. Wähle die Datei erneut aus.' }
  }

  if (isPrivateGuestAttachment(row.original_mime)) {
    const source = Buffer.from(await original.data.arrayBuffer())
    const valid = row.original_mime === 'application/pdf' ? matchesPdf(source)
      : matchesAudioHeader(source, row.original_mime) && await validatesAudioTrack(source, row.original_mime)
    if (!valid) {
      await complete('invalid')
      return { error: 'Der Inhalt konnte nicht als unterstütztes PDF oder Audio geprüft werden.' }
    }
    if (!await complete('original_only')) return { error: 'Die Prüfung konnte nicht abgeschlossen werden.' }
    return { state: 'original_only' } as const
  }
  const video = row.original_mime.startsWith('video/')
  let preview: Buffer | null
  try {
    const source = Buffer.from(await original.data.arrayBuffer())
    const quality = video ? undefined : (await service.rpc('archive_photo_quality', { p_project: row.project_id })).data ?? undefined
    preview = video ? await makeVideoPreview(source) : (await makePhotoPreview(source, row.original_mime as PhotoType, quality)).preview
  } catch (error) {
    if (video && !(error instanceof UnsupportedVideo)) {
      await complete('reserved')
      return { error: 'Die Videovorschau konnte gerade nicht erstellt werden. Versuche es erneut oder verwende einen kürzeren Clip.' }
    }
    await complete('invalid')
    return { error: 'Der Dateiinhalt konnte nicht als unterstütztes Medium geprüft werden. Verwende JPEG, PNG oder MP4.' }
  }
  if (!preview) {
    if (!await complete('original_only')) return { error: 'Die Prüfung konnte nicht abgeschlossen werden.' }
    return { state: 'original_only' } as const
  }
  const mime = video ? 'video/mp4' : 'image/webp'
  const { error } = await service.storage.from(guestPreviews)
    .upload(pathForGuestAsset(row.project_id, id, 'preview'), preview, { contentType: mime, cacheControl: '0', upsert: true })
  if (error) {
    await complete('reserved')
    return { error: 'Die Vorschau konnte nicht gespeichert werden. Versuche es erneut.' }
  }
  if (!await complete('ready', mime, preview.length)) return { error: 'Die Prüfung konnte nicht abgeschlossen werden.' }
  return { state: 'ready' } as const
}
