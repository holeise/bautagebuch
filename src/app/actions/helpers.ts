'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireProjectAdmin } from '@/lib/project'
import { isUuid } from '@/lib/journal'
import type { FormState } from '@/lib/form-state'

function field(values: FormData, name: string, limit: number) {
  const value = values.get(name)
  return typeof value === 'string' && value.trim().length <= limit ? value.trim() : null
}

export async function saveHelper(id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const name = field(values, 'name', 120)
  const contact = field(values, 'contact', 500)
  const notes = field(values, 'notes', 3000)
  const skills = field(values, 'skills', 1000)
  const portrait = field(values, 'portrait', 36)
  if ((id !== null && !isUuid(id)) || !name || contact === null || notes === null || skills === null ||
      portrait === null || (portrait && !isUuid(portrait))) return { error: 'Prüfe Namen, Angaben und Bildauswahl.' }
  if (portrait) {
    const { data } = await client.from('project_media').select('id').eq('id', portrait).eq('project_id', projectId).eq('status', 'ready').maybeSingle()
    if (!data) return { error: 'Das ausgewählte Profilfoto ist nicht verfügbar.' }
  }
  const fields = { name, contact, notes, skills, portrait_id: portrait || null }
  const result = id
    ? await client.from('helpers').update(fields).eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
    : await client.from('helpers').insert({ ...fields, project_id: projectId }).select('id').single()
  if (result.error || !result.data) return { error: 'Das Profil konnte nicht gespeichert werden.' }
  revalidatePath('/admin/helfer')
  if (!id) redirect(`/admin/helfer/${result.data.id}`)
  revalidatePath(`/admin/helfer/${id}`)
  return { success: 'Profil gespeichert.' }
}

export async function deleteHelper(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const result = await client.from('helpers').delete().eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (result.error?.code === '23503' || result.error?.code === '23001') return { error: 'Zu diesem Profil gibt es noch Stundenbuchungen. Entferne diese zuerst.' }
  if (result.error || !result.data) return { error: 'Das Profil konnte nicht gelöscht werden.' }
  revalidatePath('/admin/helfer')
  redirect('/admin/helfer')
}

export async function saveHelperWork(id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const helper = field(values, 'helper', 36)
  const day = field(values, 'day', 36)
  const hours = field(values, 'hours', 2)
  const mins = field(values, 'mins', 2)
  const activity = field(values, 'activity', 1000)
  if ((id !== null && !isUuid(id)) || !helper || !isUuid(helper) || !day || !isUuid(day) || activity === null ||
    hours === null || mins === null || !/^\d{0,2}$/.test(hours) || !/^\d{0,2}$/.test(mins) || Number(mins) >= 60) {
    return { error: 'Wähle Helfer und Bautag. Gib volle Stunden und Minuten ein.' }
  }
  const minutes = Number(hours) * 60 + Number(mins)
  if (minutes < 1 || minutes > 1440) return { error: 'Erlaubt sind eine Minute bis 24 Stunden je Person und Bautag.' }
  const result = id
    ? await client.from('helper_work').update({ minutes, activity }).eq('id', id).eq('project_id', projectId)
      .eq('helper_id', helper).eq('day_id', day).select('id').maybeSingle()
    : await client.from('helper_work').insert({ project_id: projectId, helper_id: helper, day_id: day, minutes, activity })
      .select('id').single()
  if (result.error?.code === '23505') return { error: 'Für diese Person gibt es an diesem Bautag bereits eine Buchung. Bearbeite die vorhandene Buchung.' }
  if (result.error || !result.data) return { error: 'Die Stunden konnten nicht gespeichert werden.' }
  revalidatePath('/admin/helfer')
  revalidatePath('/admin')
  revalidatePath('/')
  revalidatePath(`/admin/helfer/${helper}`)
  return { success: 'Arbeitszeit gespeichert.' }
}

export async function deleteHelperWork(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const result = await client.from('helper_work').delete().eq('project_id', projectId).eq('id', id)
    .select('helper_id').maybeSingle()
  if (result.error || !result.data) return { error: 'Die Buchung konnte nicht gelöscht werden.' }
  revalidatePath('/admin/helfer')
  revalidatePath('/admin')
  revalidatePath('/')
  revalidatePath(`/admin/helfer/${result.data.helper_id}`)
  return { success: 'Arbeitszeit gelöscht.' }
}

export async function saveHelperVisibility(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const share = values.get('share') === 'on'
  const { error } = await client.from('helper_visibility').upsert({ project_id: projectId, share_totals: share })
  if (error) return { error: 'Die Freigabe konnte nicht gespeichert werden.' }
  revalidatePath('/admin/helfer')
  revalidatePath('/')
  return { success: share ? 'Gesamtzahlen der veröffentlichten Bautage freigegeben.' : 'Gesamtzahlen bleiben privat.' }
}
