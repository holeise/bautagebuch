'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { isUuid } from '@/lib/journal'
import { isJournalDate } from '@/lib/journal-fields'
import { parseSketch } from '@/lib/meeting-fields'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'

function value(form: FormData, key: string, max: number) {
  const result = form.get(key)
  return typeof result === 'string' && result.trim().length <= max ? result.trim() : null
}

export async function createMeeting(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const date = value(values, 'date', 10)
  const title = value(values, 'title', 160)
  if (!title || !date || !isJournalDate(date)) return { error: 'Gib ein Datum und einen Titel ein.' }
  const { data, error } = await client.from('meetings').insert({ project_id: projectId, title, meeting_date: date }).select('id').single()
  if (error || !data) return { error: 'Die Besprechung konnte nicht angelegt werden.' }
  revalidatePath('/admin/besprechungen')
  redirect(`/admin/besprechungen/${data.id}`)
}

export async function updateMeeting(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const date = value(values, 'date', 10)
  const time = value(values, 'time', 5)
  const title = value(values, 'title', 160)
  const company = value(values, 'company', 160)
  const trade = value(values, 'trade', 120)
  const participants = value(values, 'participants', 1500)
  const contacts = values.getAll('contact')
  if (!isUuid(id) || !date || !isJournalDate(date) || !title || time === null || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
      company === null || trade === null || participants === null ||
      contacts.length > 30 || contacts.some((entry) => typeof entry !== 'string' || !isUuid(entry))) {
    return { error: 'Prüfe Datum, Uhrzeit und Angaben zur Besprechung.' }
  }
  const { data, error } = await client.rpc('save_meeting_detail', {
    p_project: projectId, p_id: id, p_title: title, p_date: date, p_time: time || null, p_company: company,
    p_trade: trade, p_participants: participants, p_contacts: contacts as string[],
  })
  if (error || !data) return { error: 'Die Besprechung konnte nicht gespeichert werden.' }
  revalidatePath('/admin/besprechungen')
  revalidatePath(`/admin/besprechungen/${id}`)
  return { success: 'Besprechungsdaten gespeichert.' }
}

export async function saveMeetingNotes(id: string, version: number, draft: { notes: string; sketch: unknown; background: string }) {
  const { client, projectId } = await requireProjectAdmin()
  const sketch = parseSketch(draft?.sketch)
  if (!isUuid(id) || !Number.isInteger(version) || version < 1 || !sketch || typeof draft.notes !== 'string' ||
      draft.notes.length > 25000 || typeof draft.background !== 'string' || (draft.background && !isUuid(draft.background))) {
    return { error: 'Prüfe Notizen, Zeichnung und Hintergrund.' }
  }
  if (draft.background) {
    const { data } = await client.from('project_documents').select('id').eq('id', draft.background).eq('project_id', projectId)
      .eq('meeting_id', id).eq('state', 'ready').in('mime', ['image/jpeg', 'image/png']).maybeSingle()
    if (!data) return { error: 'Der gewählte Hintergrund ist nicht verfügbar.' }
  }
  const { data, error } = await client.from('meetings').update({
    notes: draft.notes, sketch, background_id: draft.background || null,
  }).eq('id', id).eq('project_id', projectId).eq('sketch_version', version).select('sketch_version').maybeSingle()
  if (error) return { error: 'Die Notizen konnten nicht gespeichert werden. Versuche es erneut.' }
  if (!data) return { error: 'Der Stand wurde inzwischen geändert. Sichere deinen Text und lade die Seite neu.' }
  return { version: data.sketch_version }
}

export async function removeMeeting(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const result = await client.from('meetings').delete().eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (result.error || !result.data) return { error: 'Die Besprechung konnte nicht gelöscht werden. Entferne zuerst ihre Anhänge.' }
  revalidatePath('/admin/besprechungen')
  redirect('/admin/besprechungen')
}
