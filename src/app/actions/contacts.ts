'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { contactFields, emailHref, informationKinds, webHref, type ContactFields, type ContactInformationFields } from '@/lib/contact-fields'
import { isJournalDate } from '@/lib/journal-fields'
import { isUuid } from '@/lib/journal'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'

export async function saveContact(id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (id !== null && !isUuid(id)) return { error: 'Ungültiger Kontakt.' }
  const fields: Partial<ContactFields> = {}
  for (const [key, spec] of Object.entries(contactFields)) {
    const raw = values.get(key)
    if (typeof raw !== 'string' || raw.trim().length > spec.limit) return { error: `Prüfe das Feld „${spec.label}“.` }
    fields[key as keyof ContactFields] = raw.trim()
  }
  const input = fields as ContactFields
  if (!input.company) return { error: 'Gib eine Firma ein.' }
  if (input.email && !emailHref(input.email)) return { error: 'Gib eine gültige E-Mail-Adresse ein.' }
  if (input.website && !webHref(input.website)) return { error: 'Gib eine vollständige Webadresse mit https:// oder http:// ein.' }
  const result = id
    ? await client.from('contacts').update(input).eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
    : await client.from('contacts').insert({ ...input, project_id: projectId }).select('id').single()
  if (result.error || !result.data) return { error: 'Der Kontakt konnte nicht gespeichert werden.' }
  revalidatePath('/admin/kontakte')
  revalidatePath(`/admin/kontakte/${result.data.id}`)
  redirect(`/admin/kontakte/${result.data.id}`)
}

export async function deleteContact(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const { data, error } = await client.from('contacts').delete().eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Kontakt konnte nicht gelöscht werden. Prüfe, ob er noch verknüpft ist.' }
  revalidatePath('/admin/kontakte')
  redirect('/admin/kontakte')
}

export async function saveContactInformation(contact: string, id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const date = values.get('entry_date')
  const kind = values.get('kind')
  const title = values.get('title')
  const body = values.get('body')
  if (!isUuid(contact) || (id && !isUuid(id)) || typeof date !== 'string' || !isJournalDate(date) ||
      typeof kind !== 'string' || !Object.hasOwn(informationKinds, kind) ||
      typeof title !== 'string' || title.trim().length > 160 || typeof body !== 'string' ||
      !body.trim() || body.trim().length > 6000) return { error: 'Prüfe Datum, Informationsart und Freitext.' }
  const input = { entry_date: date, kind: kind as ContactInformationFields['kind'], title: title.trim(), body: body.trim() }
  const result = id
    ? await client.from('contact_information').update(input).eq('project_id', projectId).eq('contact_id', contact).eq('id', id).select('id').maybeSingle()
    : await client.from('contact_information').insert({ ...input, project_id: projectId, contact_id: contact }).select('id').single()
  if (result.error || !result.data) return { error: 'Die Information konnte nicht gespeichert werden.' }
  revalidatePath(`/admin/kontakte/${contact}`)
  return { success: 'Information gespeichert.' }
}

export async function deleteContactInformation(contact: string, id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(contact) || !isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const { data, error } = await client.from('contact_information').delete().eq('project_id', projectId)
    .eq('contact_id', contact).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Die Information konnte nicht gelöscht werden.' }
  revalidatePath(`/admin/kontakte/${contact}`)
  return { success: 'Information gelöscht.' }
}

export async function linkContactFile(contact: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const id = values.get('document')
  if (!isUuid(contact) || typeof id !== 'string' || !isUuid(id)) return { error: 'Wähle ein Dokument aus.' }
  const { data, error } = await client.rpc('attach_contact_document', {
    p_project: projectId, p_contact: contact, p_document: id, p_sha: null, p_size: null,
  })
  if (error || !data) return { error: 'Das Dokument konnte nicht zugeordnet werden.' }
  revalidatePath(`/admin/kontakte/${contact}`)
  return { success: 'Vorhandenes Dokument zugeordnet.' }
}

export async function unlinkContactFile(contact: string, id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(contact) || !isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige das Entfernen.' }
  const { data, error } = await client.rpc('detach_contact_document', { p_project: projectId, p_contact: contact, p_document: id })
  if (error || !data) return { error: 'Der Anhang konnte nicht entfernt werden.' }
  revalidatePath(`/admin/kontakte/${contact}`)
  return { success: 'Anhang von der Karteikarte entfernt.' }
}
