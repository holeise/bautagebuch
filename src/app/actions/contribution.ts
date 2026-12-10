'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { isUuid } from '@/lib/journal'
import { isJournalDate } from '@/lib/journal-fields'
import { requireProjectAdmin } from '@/lib/project'
import { publicClient } from '@/lib/supabase/server'
import { cleanDetachedGuestMedia } from '@/lib/guest-media-cleanup'
import { guestFileCount } from '@/lib/guest-media-fields'
import { getVisitor, visitorCookie, visitorCookieOptions, visitorSecretPattern } from '@/lib/visitor'
import type { FormState } from '@/lib/form-state'

export async function sendContribution(id: string, _: FormState, values: FormData): Promise<FormState> {
  const guest = await getVisitor()
  if (!guest) return { error: 'Deine Einladung ist nicht mehr gültig. Öffne den Einladungslink erneut.' }
  const name = values.get('name')
  const message = values.get('message')
  const day = values.get('day')
  const date = values.get('date')
  const assets = values.getAll('asset')
  if (!isUuid(id) || typeof name !== 'string' || name.length > 120 || typeof message !== 'string' ||
      (!message.trim() && assets.length === 0) || message.length > 6000 || assets.length > guestFileCount ||
      assets.some((asset) => typeof asset !== 'string' || !isUuid(asset)) || typeof date !== 'string' ||
      typeof day !== 'string' || (day ? !isUuid(day) : !isJournalDate(date))) {
    return { error: 'Prüfe das Datum oder den ausgewählten Bautag sowie den Text deines Beitrags.' }
  }
  const shared = guest.scope === 'project' &&
    (await guest.client.rpc('visitor_is_shared', { p_secret: guest.secret })).data === true
  if (shared && (!name.trim() || !message.trim())) return { error: 'Gib deinen Namen und einen Kommentar ein.' }
  const args = {
    p_secret: guest.secret, p_id: id, p_day_id: day || null, p_date: day ? null : date, p_name: name, p_message: message,
  }
  const { data, error } = assets.length
    ? await guest.client.rpc('submit_visitor_contribution_with_media', { ...args, p_assets: assets as string[] })
    : await guest.client.rpc('submit_visitor_contribution', args)
  if (data === 'limited') return { error: 'Über diesen Link wurden gerade viele Beiträge gesendet. Versuche es in einer Stunde erneut.' }
  if (error || data !== 'saved') return { error: 'Der Beitrag konnte nicht eingereicht werden. Prüfe deinen Zugang und versuche es erneut.' }
  return { success: shared ? 'Vielen Dank für deinen Beitrag zu Casa del Holei!' : 'Dein Beitrag ist eingegangen. Er wird vor der Freigabe geprüft.' }
}

export async function processContribution(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const day = values.get('day')
  const date = values.get('date')
  const name = values.get('name')
  const message = values.get('message')
  const status = values.get('status')
  if (!isUuid(id) || typeof date !== 'string' || !isJournalDate(date) ||
    typeof day !== 'string' || (day !== '' && !isUuid(day)) ||
    typeof name !== 'string' || name.length > 120 ||
    typeof message !== 'string' || message.length > 6000 ||
    (status !== 'pending' && status !== 'approved' && status !== 'rejected') ||
    (status === 'approved' && (!day || values.get('confirm') !== 'on'))) {
    return { error: 'Prüfe Datum und Text. Wähle zum Freigeben einen Bautag und bestätige die Freigabe.' }
  }
  if (!message.trim()) {
    const { data } = await client.from('guest_media').select('id').eq('project_id', projectId).eq('contribution_id', id).limit(1)
    if (!data?.length) return { error: 'Ein Beitrag ohne Dateien braucht einen Text.' }
  }
  const { data, error } = await client.from('visitor_contributions').update({
    day_id: day || null, contribution_date: date, author_name: name.trim(), message: message.trim(), status,
  }).eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Beitrag konnte nicht gespeichert werden.' }
  revalidatePath('/admin/medieneingang')
  revalidatePath('/admin')
  return { success: 'Beitrag gespeichert.' }
}

export async function removeContribution(id: string, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Löschung.' }
  const { data, error } = await client.from('visitor_contributions').delete()
    .eq('id', id).eq('project_id', projectId).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Beitrag konnte nicht gelöscht werden.' }
  revalidatePath('/admin/medieneingang')
  revalidatePath('/admin')
  return { success: 'Beitrag gelöscht. Die Dateien werden nach Ablauf der Uploadfrist bereinigt.' }
}

export async function leaveVisitorSession() {
  const store = await cookies()
  const secret = store.get(visitorCookie)?.value
  if (secret && visitorSecretPattern.test(secret)) {
    await publicClient()?.rpc('end_visitor_session', { p_secret: secret })
  }
  store.set(visitorCookie, '', { ...visitorCookieOptions, maxAge: 0 })
  redirect('/')
}

export async function cleanupGuestUploads(): Promise<FormState> {
  const { projectId } = await requireProjectAdmin()
  const result = await cleanDetachedGuestMedia(projectId)
  if (result.error) return { error: result.error }
  return { success: result.count ? `Bereinigte abgelaufene Dateien: ${result.count}.` : 'Es gibt keine abgelaufenen Dateien zur Bereinigung.' }
}

export async function reviewContribution(id: string, operation: 'approved' | 'rejected'): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || (operation !== 'approved' && operation !== 'rejected')) return { error: 'Ungültige Aktion.' }
  const { data: row } = await client.from('visitor_contributions').select('day_id')
    .eq('id', id).eq('project_id', projectId).eq('status', 'pending').maybeSingle()
  if (!row) return { error: 'Dieser Beitrag wurde bereits bearbeitet.' }
  if (operation === 'approved') {
    const { data: day } = row.day_id ? await client.from('journal_publications').select('day_id')
      .eq('day_id', row.day_id).eq('project_id', projectId).maybeSingle() : { data: null }
    if (!day) return { error: 'Ordne den Beitrag zuerst einem veröffentlichten Bautag zu.' }
  }
  const { data, error } = await client.from('visitor_contributions').update({ status: operation })
    .eq('id', id).eq('project_id', projectId).eq('status', 'pending').select('id').maybeSingle()
  if (error || !data) return { error: 'Der Beitrag konnte nicht geprüft werden.' }
  revalidatePath('/admin/medieneingang')
  revalidatePath('/admin')
  return { success: operation === 'approved' ? 'Beitrag freigegeben.' : 'Beitrag abgelehnt.' }
}
