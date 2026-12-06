'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { entryLabels, parseEuro, type BudgetKind } from '@/lib/budget-fields'
import { isUuid } from '@/lib/journal'
import { isJournalDate } from '@/lib/journal-fields'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'

function value(form: FormData, key: string, limit: number) {
  const input = form.get(key)
  return typeof input === 'string' && input.trim().length <= limit ? input.trim() : null
}

function refresh(position?: string) {
  revalidatePath('/admin/budget')
  revalidatePath('/admin')
  if (position) revalidatePath(`/admin/budget/${position}`)
}

export async function saveBudgetLimit(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const cents = parseEuro(value(values, 'limit', 18) ?? '')
  if (cents === null || cents < 0) return { error: 'Gib ein Gesamtbudget in Euro ein.' }
  const { error } = await client.from('budget_settings').upsert({ project_id: projectId, limit_cents: cents })
  if (error) return { error: 'Das Gesamtbudget konnte nicht gespeichert werden.' }
  refresh()
  return { success: 'Gesamtbudget gespeichert.' }
}

export async function saveBudgetPosition(id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const title = value(values, 'title', 160)
  const trade = value(values, 'trade', 120)
  const category = value(values, 'category', 120)
  const din = value(values, 'din', 3)
  const cents = parseEuro(value(values, 'planned', 18) ?? '')
  const contact = value(values, 'contact', 36)
  const day = value(values, 'day', 36)
  if ((id !== null && !isUuid(id)) || !title || trade === null || category === null || din === null ||
      (din && !/^\d{3}$/.test(din)) || cents === null || cents < 0 || contact === null || day === null ||
      (contact && !isUuid(contact)) || (day && !isUuid(day))) return { error: 'Prüfe Bezeichnung, Betrag und Verknüpfungen.' }
  const row = { title, trade, category, din_group: din, planned_cents: cents, contact_id: contact || null, day_id: day || null }
  const result = id
    ? await client.from('budget_positions').update(row).eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
    : await client.from('budget_positions').insert({ ...row, project_id: projectId }).select('id').single()
  if (result.error || !result.data) return { error: 'Die Budgetposition konnte nicht gespeichert werden.' }
  refresh(result.data.id)
  if (!id) redirect(`/admin/budget/${result.data.id}`)
  return { success: 'Budgetposition gespeichert.' }
}

export async function saveBudgetEntry(position: string, kind: BudgetKind, id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const reference = value(values, 'reference', 160)
  const date = value(values, 'date', 10)
  const due = value(values, 'due', 10)
  const parent = value(values, 'parent', 36)
  const cents = parseEuro(value(values, 'amount', 18) ?? '')
  if (!isUuid(position) || (id !== null && !isUuid(id)) || !Object.hasOwn(entryLabels, kind) ||
      !reference || !date || !isJournalDate(date) || due === null || (due && !isJournalDate(due)) ||
      parent === null || (parent && !isUuid(parent)) || cents === null || cents === 0 || (kind !== 'variation' && cents < 0)) {
    return { error: 'Prüfe Nummer, Datum, Betrag und Zuordnung.' }
  }
  const fields = { reference, entry_date: date, due_date: kind === 'invoice' ? due || null : null, amount_cents: cents }
  const result = id
    ? await client.from('budget_entries').update(fields).eq('project_id', projectId).eq('position_id', position).eq('id', id)
      .eq('kind', kind).select('id').maybeSingle()
    : await client.from('budget_entries').insert({ ...fields, project_id: projectId, position_id: position, kind, parent_id: parent || null })
      .select('id').single()
  if (result.error?.code === '23514') return { error: 'Prüfe den Betrag. Zahlungen dürfen die Rechnungssumme nicht überschreiten.' }
  if (result.error?.code === '23505') return { error: 'Diese Rechnungsnummer gibt es bereits in der Budgetposition.' }
  if (result.error || !result.data) return { error: 'Der Eintrag konnte nicht gespeichert werden. Prüfe die Zuordnung.' }
  refresh(position)
  return { success: 'Eintrag gespeichert.' }
}

export async function deleteBudgetEntry(position: string, id: string | null, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(position) || (id !== null && !isUuid(id)) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const result = id
    ? await client.from('budget_entries').delete().eq('project_id', projectId).eq('position_id', position).eq('id', id).select('id').maybeSingle()
    : await client.from('budget_positions').delete().eq('project_id', projectId).eq('id', position).select('id').maybeSingle()
  if (result.error || !result.data) return { error: 'Die Löschung war nicht möglich. Entferne zuerst abhängige Einträge.' }
  refresh(position)
  if (!id) redirect('/admin/budget')
  return { success: 'Eintrag gelöscht.' }
}
