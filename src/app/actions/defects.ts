'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { defectStates, priorities, type DefectState, type Priority } from '@/lib/defect-fields'
import { isUuid } from '@/lib/journal'
import { isJournalDate } from '@/lib/journal-fields'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'

function value(form: FormData, key: string, limit: number) {
  const raw = form.get(key)
  return typeof raw === 'string' && raw.trim().length <= limit ? raw.trim() : null
}

function refresh(id: string) {
  revalidatePath('/admin/maengel')
  revalidatePath('/admin')
  revalidatePath(`/admin/maengel/${id}`)
}

export async function saveDefect(id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const title = value(values, 'title', 160)
  const description = value(values, 'description', 12000)
  const trade = value(values, 'trade', 120)
  const date = value(values, 'date', 10)
  const due = value(values, 'due', 10)
  const closed = value(values, 'closed', 10)
  const state = value(values, 'state', 10)
  const priority = value(values, 'priority', 10)
  const contact = value(values, 'contact', 36)
  const task = value(values, 'task', 36)
  const day = value(values, 'day', 36)
  if ((id !== null && !isUuid(id)) || !title || description === null || trade === null || !date || !isJournalDate(date) ||
      due === null || (due && !isJournalDate(due)) || closed === null || (closed && (!isJournalDate(closed) || closed < date)) ||
      !state || !Object.hasOwn(defectStates, state) || !priority || !Object.hasOwn(priorities, priority) ||
      [contact, task, day].some((item) => item === null || (item !== '' && !isUuid(item)))) {
    return { error: 'Prüfe Daten, Status, Priorität und Zuordnungen.' }
  }
  const fields = {
    title, description, trade, reported_date: date, due_date: due || null, closed_date: closed || null,
    priority: priority as Priority, state: state as DefectState, contact_id: contact || null, task_id: task || null, day_id: day || null,
  }
  const result = id
    ? await client.from('defects').update(fields).eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
    : await client.from('defects').insert({ ...fields, project_id: projectId }).select('id').single()
  if (result.error || !result.data) return { error: 'Der Mangel konnte nicht gespeichert werden.' }
  refresh(result.data.id)
  if (!id) redirect(`/admin/maengel/${result.data.id}`)
  return { success: 'Mangel gespeichert.' }
}

export async function deleteDefect(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const result = await client.from('defects').delete().eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
  if (result.error || !result.data) return { error: 'Der Mangel konnte nicht gelöscht werden.' }
  refresh(id)
  redirect('/admin/maengel')
}

export async function attachDefectPhoto(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const photo = value(values, 'photo', 36)
  const stage = value(values, 'stage', 6)
  if (!isUuid(id) || !photo || !isUuid(photo) || (stage !== 'before' && stage !== 'after')) return { error: 'Wähle ein internes Foto und einen Zeitpunkt.' }
  const result = await client.from('defect_photos')
    .insert({ project_id: projectId, defect_id: id, photo_id: photo, stage }).select('photo_id').single()
  if (result.error?.code === '23505') return { error: 'Dieses Foto ist bereits zugeordnet.' }
  if (result.error) return { error: 'Das Foto konnte nicht zugeordnet werden. Ein Mängelfoto muss privat sein.' }
  refresh(id)
  return { success: 'Foto zugeordnet.' }
}

export async function removeDefectPhoto(id: string, photo: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || !isUuid(photo) || values.get('confirm') !== 'on') return { error: 'Bestätige die Entfernung.' }
  const result = await client.from('defect_photos').delete().eq('project_id', projectId).eq('defect_id', id).eq('photo_id', photo)
    .select('photo_id').maybeSingle()
  if (result.error || !result.data) return { error: 'Die Zuordnung konnte nicht entfernt werden.' }
  refresh(id)
  return { success: 'Fotozuordnung entfernt.' }
}
