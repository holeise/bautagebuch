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
  const activity = values.get('active_setting') === '1' ? { is_active: values.get('active') === 'on' } : {}
  const result = id
    ? await client.from('helpers').update({ ...fields, ...activity }).eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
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
  if (result.error?.code === '23503' || result.error?.code === '23001') return { error: 'Dieses Profil hat gespeicherte Einsätze oder historische Buchungen. Du kannst es deaktivieren.' }
  if (result.error || !result.data) return { error: 'Das Profil konnte nicht gelöscht werden.' }
  revalidatePath('/admin/helfer')
  redirect('/admin/helfer')
}


export async function addHelperFromDay(value: FormDataEntryValue | null) {
  const { client, projectId } = await requireProjectAdmin()
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 120) return { error: 'Gib einen Namen mit höchstens 120 Zeichen ein.' }
  const { data, error } = await client.from('helpers').insert({ project_id: projectId, name })
    .select('id, name, is_active').single()
  if (error || !data) return { error: 'Das Helferprofil konnte nicht angelegt werden.' }
  revalidatePath('/admin/helfer')
  return { helper: data }
}
