'use server'

import { createHash } from 'node:crypto'
import { storageService } from '@/lib/supabase/storage-service'
import { revalidatePath } from 'next/cache'
import { supabaseConfig } from '@/lib/supabase/config'
import { isUuid } from '@/lib/journal'
import { makeVideoPreview, UnsupportedVideo, VideoTooLong } from '@/lib/video-processing'
import { uploadChunkBytes } from '@/lib/resumable-upload'
import { makePhotoPreview } from '@/lib/media-processing'
import { adminVideoLimit, isProjectVideo, originalsBucket, photoLimit, photoTypes, previewsBucket, projectPreviewFile, type PhotoType, type ProjectMediaType } from '@/lib/media-fields'
import { requireProjectAdmin } from '@/lib/project'
import { parseAnnotations } from '@/lib/photo-annotations'
import type { FormState } from '@/lib/form-state'

export async function startPhoto(id: string, name: string, mime: string, size: number, dayId: string | null, checksum?: string, fallback = false, fromJournal = false) {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || typeof name !== 'string' || name.trim().length === 0 || name.length > 200 ||
    (!photoTypes.includes(mime as PhotoType) && !isProjectVideo(mime)) || !Number.isInteger(size) || size < 1 || size > (isProjectVideo(mime) ? adminVideoLimit : photoLimit) ||
    (dayId !== null && !isUuid(dayId))) {
    return { error: 'Wähle ein JPEG-, PNG-, WebP- oder HEIC-Foto bis 12 MiB oder ein MP4/MOV bis 48 MiB.' }
  }
  if (typeof checksum === 'string' && /^[a-f0-9]{64}$/.test(checksum)) {
    const { data: duplicate } = await client.from('archive_assets').select('source_id')
      .eq('project_id', projectId).eq('source_kind', 'photo').eq('sha256', checksum)
      .eq('original_bytes', size).eq('eligible', true).limit(1).maybeSingle()
    if (duplicate) {
      if (!fromJournal || !dayId) return { saved: true, duplicate: duplicate.source_id }
      const { data: item } = await client.from('project_media').select('day_id')
        .eq('project_id', projectId).eq('id', duplicate.source_id).maybeSingle()
      if (item?.day_id === dayId) return { saved: true }
      if (item?.day_id === null) {
        const { data: attached } = await client.rpc('edit_day_media', {
          p_project: projectId, p_day: dayId, p_media: duplicate.source_id, p_operation: 'attach', p_caption: null,
        })
        if (attached) return { saved: true }
      }
      return { error: 'Das Original ist bereits gespeichert. Prüfe seine Zuordnung unter Fotos und Videos.' }
    }
  }
  const { data: existing, error: lookupError } = await client.from('project_media').select('status, created_at, day_id')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (lookupError) return { error: 'Der Upload konnte nicht vorbereitet werden.' }
  if (existing && existing.day_id !== dayId) return { error: 'Die Upload-Reservierung gehört zu einem anderen Bautag.' }
  if (existing?.status === 'ready' || existing?.status === 'original_only') return { saved: true }
  if (existing && Date.parse(existing.created_at) < Date.now() - 45 * 60 * 1000) {
    return { error: 'Diese Upload-Reservierung ist abgelaufen. Wähle die Datei neu aus.' }
  }
  if (!existing) {
    const { error } = await client.from('project_media').insert({
      id, project_id: projectId, day_id: dayId, original_name: name.trim(), original_mime: mime as ProjectMediaType, original_bytes: size, resumable: size > uploadChunkBytes,
      ...(fromJournal && dayId ? { share_with_day: true } : {}),
    })
    if (error) return { error: error.message.startsWith('archive_')
      ? 'Das Datei- oder Projektlimit ist erreicht. Prüfe die Einstellungen unter iCloud & Speicher.'
      : 'Der Upload konnte nicht vorbereitet werden. Prüfe den ausgewählten Bautag.' }
  }
  const object = `${projectId}/${id}/original`
  const storage = client.storage.from(originalsBucket)
  if ((await storage.exists(object)).data) return { retryProcessing: true }
  const { data, error } = await storage.createSignedUploadUrl(object, { upsert: false })
  if (error || !data) return { retryProcessing: true }
  const config = supabaseConfig()
  if (!fallback && size > uploadChunkBytes && config && data.token) {
    const endpoint = new URL('/storage/v1/upload/resumable/sign', config.url)
    if (/^[a-z0-9]+\.supabase\.co$/.test(endpoint.hostname)) {
      endpoint.hostname = endpoint.hostname.replace('.supabase.co', '.storage.supabase.co')
    }
    return { resumable: { endpoint: endpoint.href, signature: data.token, object, bucket: originalsBucket, apiKey: config.key } }
  }
  return { url: data.signedUrl, apiKey: config?.key }
}

export async function finishPhoto(id: string) {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id)) return { error: 'Ungültiges Foto.' }
  const { data, error } = await client.from('project_media').select('status, original_mime, original_bytes, created_at')
    .eq('id', id).eq('project_id', projectId).maybeSingle()
  if (error || !data) return { error: 'Das Foto wurde nicht gefunden.' }
  if (data.status !== 'pending') return { status: data.status }
  if (Date.parse(data.created_at) < Date.now() - 175 * 60 * 1000) {
    return { error: 'Diese Upload-Reservierung ist abgelaufen. Wähle die Datei neu aus.' }
  }
  const path = `${projectId}/${id}`
  const download = await client.storage.from(originalsBucket).download(path + '/original')
  if (download.error || !download.data) return { error: 'Das Original ist noch nicht verfügbar. Wiederhole den Upload.' }
  const video = isProjectVideo(data.original_mime)
  if (download.data.size !== data.original_bytes || download.data.size > (video ? adminVideoLimit : photoLimit)) return { error: 'Die Größe des Originals stimmt nicht mit dem Upload überein.' }

  const settings = await client.from('archive_settings').select('photo_quality').eq('project_id', projectId).maybeSingle()
  let source: Buffer
  let image: Awaited<ReturnType<typeof makePhotoPreview>>
  try {
    source = Buffer.from(await download.data.arrayBuffer())
    image = video ? { preview: await makeVideoPreview(source, true), date: null }
      : await makePhotoPreview(source, data.original_mime as PhotoType, settings.data?.photo_quality)
  } catch (error) {
    if (video) {
      if (error instanceof VideoTooLong) return { error: 'Wähle einen kürzeren Clip unter 90 Sekunden oder nutze eine kleinere MP4-Datei.' }
      return { error: error instanceof UnsupportedVideo ? 'Diese Datei konnte nicht als MP4/MOV geprüft werden.'
        : 'Das Video konnte gerade nicht verarbeitet werden. Versuche es mit einem kürzeren MP4-Clip erneut.' }
    }
    return { error: 'Die Datei konnte nicht als unterstütztes Foto geprüft werden. Exportiere eine JPEG- oder PNG-Kopie und lade sie hoch.' }
  }
  if (image.preview) {
    const { error } = await client.storage.from(previewsBucket).upload(path + '/' + projectPreviewFile(data.original_mime), image.preview, {
      contentType: video ? 'video/mp4' : 'image/webp', cacheControl: '0', upsert: true,
    })
    if (error) return { error: 'Die Vorschau konnte nicht gespeichert werden. Wiederhole die Verarbeitung.' }
  }
  const status = image.preview ? 'ready' : 'original_only'
  const { data: updated, error: updateError } = await client.from('project_media')
    .update({ status, preview_bytes: image.preview?.length ?? null, captured_on: image.date })
    .eq('project_id', projectId).eq('id', id).select('status').maybeSingle()
  if (updateError || !updated) return { error: 'Die Verarbeitung konnte nicht abgeschlossen werden.' }
  await storageService()?.rpc('record_archive_checksum', {
    p_project: projectId, p_kind: 'photo', p_source: id, p_sha: createHash('sha256').update(source).digest('hex'),
  })
  revalidatePath('/admin/medien')
  return { status }
}

export async function savePhoto(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const day = values.get('day')
  const caption = values.get('caption')
  const position = values.get('position')
  const publish = values.get('publish') === 'on'
  const cover = values.get('cover') === 'on'
  if (!isUuid(id) || typeof day !== 'string' || (day !== '' && !isUuid(day)) ||
    typeof caption !== 'string' || caption.length > 500 ||
    typeof position !== 'string' || !/^\d{1,5}$/.test(position) || Number(position) > 10000 ||
    (publish && !day) || (cover && !publish)) {
    return { error: 'Prüfe Bautag, Bildunterschrift, Reihenfolge und Freigabe.' }
  }
  const { data, error } = await client.from('project_media').update({
    day_id: day || null, caption: caption.trim(), position: Number(position), is_published: publish, is_cover: cover,
  }).eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
  if (error?.code === '23514' && publish) return { error: 'Das Foto ist noch nicht freigabefähig oder gehört zu einem privaten Mangel.' }
  if (error?.code === '23505') return { error: 'Dieser Bautag hat schon ein Titelbild. Entferne zuerst dessen Titelbild-Auswahl.' }
  if (error || !data) return { error: 'Die Fotoeinstellungen konnten nicht gespeichert werden.' }
  revalidatePath('/')
  revalidatePath('/galerie')
  revalidatePath('/admin/medien')
  return { success: 'Fotoeinstellungen gespeichert.' }
}

export async function savePhotoAnnotations(id: string, value: unknown, confirmed: boolean): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const marks = parseAnnotations(value)
  if (!isUuid(id) || !marks) return { error: 'Die Markierungen enthalten ungültige Werte.' }
  let query = client.from('project_media').update({ annotations: marks })
    .eq('project_id', projectId).eq('id', id).eq('status', 'ready').not('original_mime', 'like', 'video/%')
  if (confirmed !== true) query = query.eq('is_published', false)
  const { data, error } = await query.select('id').maybeSingle()
  if (error || !data) return { error: 'Die Markierungen konnten nicht gespeichert werden.' }
  revalidatePath('/admin/medien')
  revalidatePath('/admin/maengel', 'layout')
  revalidatePath('/galerie')
  return { success: 'Markierungen gespeichert.' }
}

export async function saveGuestAnnotations(id: string, value: unknown, confirmed: boolean): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const marks = parseAnnotations(value)
  if (!isUuid(id) || !marks || confirmed !== true) return { error: 'Prüfe und bestätige die Bildmarkierungen.' }
  const { data, error } = await client.rpc('save_guest_annotations', {
    p_project: projectId, p_asset: id, p_annotations: marks, p_confirm: confirmed,
  })
  if (!data || error) return { error: 'Das Gastfoto konnte nicht markiert werden.' }
  revalidatePath('/admin/medieneingang')
  revalidatePath('/bautagebuch', 'layout')
  revalidatePath('/galerie')
  return { success: 'Markierungen gespeichert.' }
}

export async function listDayMedia(day: string) {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(day)) return { media: [], error: 'Ungültiger Bautag.' }
  const { data, error } = await client.from('project_media')
    .select('id, caption, original_name, original_mime, status, is_published, is_cover, share_with_day, day_cover_requested')
    .eq('project_id', projectId).eq('day_id', day).neq('status', 'pending').order('position').order('created_at', { ascending: false }).order('id')
  return { media: data ?? [], error: error ? 'Die Medienliste konnte nicht geladen werden.' : undefined }
}

export async function editDayMedia(day: string, asset: string, operation: string, caption: string | null = null) {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(day) || !isUuid(asset) || !['detach', 'cover', 'caption', 'earlier', 'later'].includes(operation)) {
    return { error: 'Ungültige Medienaktion.' }
  }
  const { data, error } = await client.rpc('edit_day_media', {
    p_project: projectId, p_day: day, p_media: asset, p_operation: operation, p_caption: caption,
  })
  if (error || !data) return { error: operation === 'detach'
    ? 'Das Medium konnte nicht gelöst werden. Entferne zuerst seine Verknüpfungen in den Berichtsblöcken.'
    : 'Die Änderung am Medium konnte nicht gespeichert werden.' }
  revalidatePath('/galerie')
  return { success: 'Medium aktualisiert.' }
}
