'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { blockLabels, isJournalDate, isMediaBlock, journalFields, type JournalDraft } from '@/lib/journal-fields'
import { requireProjectAdmin } from '@/lib/project'
import type { FormState } from '@/lib/form-state'
import type { HelperHours } from '@/lib/helper-fields'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function validDraft(value: JournalDraft) {
  return value && typeof value.day_date === 'string' && isJournalDate(value.day_date) &&
    typeof value.title === 'string' && value.title.trim().length > 0 &&
    Object.entries(journalFields).every(([key, { max }]) => {
      const field = value[key as keyof typeof journalFields]
      return typeof field === 'string' && field.length <= max
    }) &&
    Array.isArray(value.blocks) && value.blocks.length <= 60 &&
    value.blocks.every((block) => {
      if (!block || !Object.hasOwn(blockLabels, block.kind) || typeof block.text !== 'string' || block.text.length > 4000) return false
      if (!isMediaBlock(block.kind)) return block.mediaIds === undefined
      return Array.isArray(block.mediaIds) && block.mediaIds.length <= (block.kind === 'gallery' ? 12 : 1)
        && block.mediaIds.every((id) => typeof id === 'string' && uuid.test(id))
    })
}

export async function createJournalDay(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const dayDate = values.get('day_date')
  const title = values.get('title')
  if (typeof dayDate !== 'string' || !isJournalDate(dayDate) ||
    typeof title !== 'string' || !title.trim() || title.length > 160) {
    return { error: 'Gib ein gültiges Datum und einen Titel ein.' }
  }
  const { data, error } = await client.from('journal_days').insert({
    project_id: projectId, day_date: dayDate, title: title.trim(),
  }).select('id').single()
  if (error || !data) return { error: 'Der Bautag konnte nicht angelegt werden.' }
  revalidatePath('/admin/bautagebuch')
  redirect(`/admin/bautagebuch/${data.id}`)
}

export async function saveJournalDraft(id: string, version: number, draft: JournalDraft, attendance?: HelperHours | string[]) {
  const { client, projectId } = await requireProjectAdmin()
  if (!uuid.test(id) || !Number.isInteger(version) || version < 1 || !validDraft(draft)) {
    return { error: 'Prüfe Datum, Titel, Textlängen und Blöcke.' }
  }
  const legacy = Array.isArray(attendance)
  if (legacy && (attendance.length > 2000 || attendance.some((helper) => typeof helper !== 'string' || !uuid.test(helper)))) {
    return { error: 'Prüfe die Helferauswahl.' }
  }
  if (attendance !== undefined && !legacy) {
    if (!attendance || typeof attendance !== 'object' ||
        ![null, Object.prototype].includes(Object.getPrototypeOf(attendance))) {
      return { error: 'Prüfe die Helferauswahl.' }
    }
    const entries = Object.entries(attendance)
    if (entries.length > 2000 || entries.some(([helper, hours]) =>
      !uuid.test(helper) || helper !== helper.toLowerCase() ||
      (hours !== null && (!Number.isInteger(hours) || hours < 0 || hours > 24)))) {
      return { error: 'Gib für Helfer ganze Stunden von 0 bis 24 ein oder lass das Feld leer.' }
    }
  }
  const { day_date, title, summary, phase, trade, weather, work_done, moments, open_issues, next_steps, blocks } = draft
  const fields = {
    day_date, title, summary, phase, trade, weather, work_done, moments, open_issues, next_steps,
    blocks: blocks.map(({ kind, text, mediaIds }) => isMediaBlock(kind) ? { kind, text, mediaIds: mediaIds!.map((id) => id.toLowerCase()) } : { kind, text }),
  }
  let saved: number | null
  if (attendance !== undefined) {
    const args = { p_project: projectId, p_day: id, p_version: version, p_draft: fields }
    const { data, error } = legacy
      ? await client.rpc('save_journal_with_attendance', { ...args, p_helpers: attendance })
      : await client.rpc('save_journal_with_helper_hours', { ...args, p_hours: attendance })
    if (error?.code === '22023' || error?.code === '23503') return { error: 'Die Helferauswahl hat sich geändert. Lade den Bautag neu.' }
    if (error) return { error: 'Bautag und Helferauswahl konnten nicht gespeichert werden. Versuche es erneut.' }
    saved = data
    if (saved !== null) {
      revalidatePath('/admin/helfer', 'layout')
      revalidatePath(`/bautagebuch/${id}`)
    }
  } else {
    const { data, error } = await client.from('journal_days').update(fields)
      .eq('id', id).eq('project_id', projectId).eq('version', version).select('version').maybeSingle()
    if (error) return { error: 'Der Entwurf konnte nicht gespeichert werden. Versuche es erneut.' }
    saved = data?.version ?? null
  }
  if (saved === null) return { error: 'Der Entwurf wurde inzwischen geändert oder gelöscht. Sichere deinen Text und lade die Seite neu.' }
  return { version: saved }
}

export async function changePublication(id: string, version: number, publish: boolean): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!uuid.test(id) || !Number.isInteger(version) || typeof publish !== 'boolean') return { error: 'Ungültiger Bautag.' }
  let result = publish
    ? await client.rpc('publish_mobile_day', { p_project: projectId, p_day: id, p_version: version })
    : await client.rpc('change_journal_publication', { p_project_id: projectId, p_day_id: id, p_version: version, p_publish: false })
  if (publish && result.error?.code === 'PGRST202') {
    result = await client.rpc('change_journal_publication', {
      p_project_id: projectId, p_day_id: id, p_version: version, p_publish: true,
    })
  }
  const { data, error } = result
  if (error?.code === '23514') return { error: 'Ein zur Freigabe ausgewähltes Foto ist einem privaten Mangel zugeordnet.' }
  if (error?.code === '22023') return { error: 'Wähle für jeden Medienblock freigegebene Medien dieses Bautags aus.' }
  if (error || !data) return { error: 'Die Freigabe konnte nicht geändert werden. Prüfe, ob die aktuelle Fassung gespeichert ist.' }
  revalidatePath('/')
  revalidatePath('/bautagebuch')
  revalidatePath('/galerie')
  revalidatePath('/admin/bautagebuch')
  revalidatePath('/admin/helfer', 'layout')
  return { success: publish ? 'Gespeicherte Fassung für eingeladene Besucher veröffentlicht.' : 'Veröffentlichung zurückgenommen.' }
}

export async function deleteJournalDay(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!uuid.test(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const { data, error } = await client.from('journal_days').delete()
    .eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Bautag konnte nicht gelöscht werden.' }
  revalidatePath('/')
  revalidatePath('/bautagebuch')
  revalidatePath('/galerie')
  revalidatePath('/admin/bautagebuch')
  revalidatePath('/admin/helfer', 'layout')
  redirect('/admin/bautagebuch')
}

export async function ensureMobileDraft(id: string, date: string, title: string) {
  const { client, projectId } = await requireProjectAdmin()
  if (!uuid.test(id) || !isJournalDate(date) || typeof title !== 'string' || !title.trim() || title.length > 160) {
    return { error: 'Gib ein Datum und einen Titel für den Bautag ein.' }
  }
  const { data, error } = await client.rpc('ensure_mobile_draft', {
    p_project: projectId, p_day: id, p_date: date, p_title: title.trim(),
  })
  if (error || data === null) return { error: 'Der Entwurf konnte nicht angelegt werden. Prüfe, ob das SQL-Upgrade ausgeführt wurde.' }
  return { version: data }
}
