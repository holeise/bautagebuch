'use server'

import { revalidatePath } from 'next/cache'
import { supabaseConfig } from '@/lib/supabase/config'
import { isUuid } from '@/lib/journal'
import { makePhotoPreview } from '@/lib/media-processing'
import { originalsBucket, photoLimit, photoTypes, previewsBucket, type PhotoType } from '@/lib/media-fields'
import { requireProjectAdmin } from '@/lib/project'
import { parseAnnotations } from '@/lib/photo-annotations'
import type { FormState } from '@/lib/form-state'

export async function startPhoto(id: string, name: string, mime: string, size: number, dayId: string | null) {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || typeof name !== 'string' || name.trim().length === 0 || name.length > 200 ||
    !photoTypes.includes(mime as PhotoType) || !Number.isInteger(size) || size < 1 || size > photoLimit ||
    (dayId !== null && !isUuid(dayId))) {
    return { error: 'Wähle ein JPEG-, PNG-, WebP- oder HEIC-Foto bis 12 MiB.' }
  }
  const { data: existing, error: lookupError } = await client.from('project_media').select('status')
    .eq('project_id', projectId).eq('id', id).maybeSingle()
  if (lookupError) return { error: 'Der Upload konnte nicht vorbereitet werden.' }
  if (existing?.status === 'ready' || existing?.status === 'original_only') return { saved: true }
  if (!existing) {
    const { error } = await client.from('project_media').insert({
      id, project_id: projectId, day_id: dayId, original_name: name.trim(), original_mime: mime as PhotoType, original_bytes: size,
    })
    if (error) return { error: 'Der Upload konnte nicht vorbereitet werden. Prüfe den ausgewählten Bautag.' }
  }
  const { data, error } = await client.storage.from(originalsBucket)
    .createSignedUploadUrl(`${projectId}/${id}/original`, { upsert: false })
  if (error || !data) return { retryProcessing: true }
  return { url: data.signedUrl, apiKey: supabaseConfig()?.key }
}

export async function finishPhoto(id: string) {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id)) return { error: 'Ungültiges Foto.' }
  const { data, error } = await client.from('project_media').select('status, original_mime, original_bytes')
    .eq('id', id).eq('project_id', projectId).maybeSingle()
  if (error || !data) return { error: 'Das Foto wurde nicht gefunden.' }
  if (data.status !== 'pending') return { status: data.status }
  const path = `${projectId}/${id}`
  const download = await client.storage.from(originalsBucket).download(path + '/original')
  if (download.error || !download.data) return { error: 'Das Original ist noch nicht verfügbar. Wiederhole den Upload.' }
  if (download.data.size !== data.original_bytes || download.data.size > photoLimit) return { error: 'Die Größe des Originals stimmt nicht mit dem Upload überein.' }

  let image: Awaited<ReturnType<typeof makePhotoPreview>>
  try {
    image = await makePhotoPreview(Buffer.from(await download.data.arrayBuffer()), data.original_mime)
  } catch {
    return { error: 'Die Datei konnte nicht als unterstütztes Foto geprüft werden. Exportiere eine JPEG- oder PNG-Kopie und lade sie hoch.' }
  }
  if (image.preview) {
    const { error } = await client.storage.from(previewsBucket).upload(path + '/preview.webp', image.preview, {
      contentType: 'image/webp', cacheControl: '0', upsert: true,
    })
    if (error) return { error: 'Die Vorschau konnte nicht gespeichert werden. Wiederhole die Verarbeitung.' }
  }
  const status = image.preview ? 'ready' : 'original_only'
  const { data: updated, error: updateError } = await client.from('project_media')
    .update({ status, preview_bytes: image.preview?.length ?? null, captured_on: image.date })
    .eq('project_id', projectId).eq('id', id).select('status').maybeSingle()
  if (updateError || !updated) return { error: 'Die Verarbeitung konnte nicht abgeschlossen werden.' }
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
    .eq('project_id', projectId).eq('id', id).eq('status', 'ready')
  if (confirmed !== true) query = query.eq('is_published', false)
  const { data, error } = await query.select('id').maybeSingle()
  if (error || !data) return { error: 'Die Markierungen konnten nicht gespeichert werden.' }
  revalidatePath('/admin/medien')
  revalidatePath('/admin/maengel', 'layout')
  revalidatePath('/galerie')
  return { success: 'Markierungen gespeichert.' }
}
