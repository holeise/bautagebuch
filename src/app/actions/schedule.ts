'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { isUuid } from '@/lib/journal'
import { isJournalDate } from '@/lib/journal-fields'
import { taskStates, type TaskState } from '@/lib/schedule-fields'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'

function value(form: FormData, key: string, limit: number) {
  const input = form.get(key)
  return typeof input === 'string' && input.trim().length <= limit ? input.trim() : null
}

export async function saveTask(id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const title = value(values, 'title', 160)
  const description = value(values, 'description', 4000)
  const section = value(values, 'section', 120)
  const trade = value(values, 'trade', 120)
  const start = value(values, 'start', 10)
  const end = value(values, 'end', 10)
  const actualStart = value(values, 'actualStart', 10)
  const actualEnd = value(values, 'actualEnd', 10)
  const progress = value(values, 'progress', 3)
  const state = value(values, 'state', 10)
  const contact = value(values, 'contact', 36)
  const meeting = value(values, 'meeting', 36)
  const day = value(values, 'day', 36)
  const predecessor = value(values, 'predecessor', 36)
  const milestone = values.get('milestone') === 'on'
  const share = values.get('share') === 'on'
  if ((id !== null && !isUuid(id)) || !title || description === null || section === null || trade === null ||
      !start || !isJournalDate(start) || !end || !isJournalDate(end) || end < start ||
      actualStart === null || actualEnd === null || (actualStart && !isJournalDate(actualStart)) ||
      (actualEnd && !isJournalDate(actualEnd)) || (actualStart && actualEnd && actualEnd < actualStart) ||
      progress === null || !/^\d{1,3}$/.test(progress) || Number(progress) > 100 ||
      !state || !Object.hasOwn(taskStates, state) ||
      [contact, meeting, day, predecessor].some((item) => item === null || (item !== '' && !isUuid(item))) ||
      (share && !milestone)) return { error: 'Prüfe Zeiträume, Fortschritt, Verknüpfungen und Freigabe.' }

  const fields = {
    title, description, section, trade, start_date: start, end_date: end, actual_start: actualStart || null,
    actual_end: actualEnd || null, progress: Number(progress), state: state as TaskState, contact_id: contact || null,
    meeting_id: meeting || null, day_id: day || null, predecessor_id: predecessor || null,
    milestone, share_milestone: share,
  }
  const result = id
    ? await client.from('project_tasks').update(fields).eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
    : await client.from('project_tasks').insert({ ...fields, project_id: projectId }).select('id').single()
  if (result.error?.code === '23514') return { error: 'Die Abhängigkeit ist zyklisch oder ein Datumsbereich ist ungültig.' }
  if (result.error || !result.data) return { error: 'Die Aufgabe konnte nicht gespeichert werden.' }
  revalidatePath('/admin/bauzeitenplan')
  revalidatePath('/admin')
  revalidatePath('/')
  revalidatePath('/admin/besprechungen', 'layout')
  if (!id) redirect(`/admin/bauzeitenplan/${result.data.id}`)
  revalidatePath(`/admin/bauzeitenplan/${id}`)
  return { success: 'Aufgabe gespeichert.' }
}

export async function deleteTask(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const result = await client.from('project_tasks').delete().eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (result.error || !result.data) return { error: 'Die Aufgabe konnte nicht gelöscht werden.' }
  revalidatePath('/admin/bauzeitenplan')
  revalidatePath('/admin')
  revalidatePath('/')
  redirect('/admin/bauzeitenplan')
}
