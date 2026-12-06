'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { contactFields, emailHref, webHref, type ContactFields } from '@/lib/contact-fields'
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
  if (!id) redirect(`/admin/kontakte/${result.data.id}`)
  revalidatePath(`/admin/kontakte/${id}`)
  return { success: 'Kontakt gespeichert.' }
}

export async function deleteContact(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const { data, error } = await client.from('contacts').delete().eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Kontakt konnte nicht gelöscht werden. Prüfe, ob er noch verknüpft ist.' }
  revalidatePath('/admin/kontakte')
  redirect('/admin/kontakte')
}
