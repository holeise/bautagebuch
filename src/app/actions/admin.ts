'use server'

import { createClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { authConfirmUrl } from '@/lib/auth-origin'
import type { FormState } from '@/lib/form-state'
import { requireProjectAdmin } from '@/lib/project'
import { supabaseConfig } from '@/lib/supabase/config'

export async function saveProjectSettings(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const name = values.get('name')
  const description = values.get('description')
  const phase = values.get('phase')
  const progress = values.get('progress')
  if (typeof name !== 'string' || typeof description !== 'string' ||
      typeof phase !== 'string' || typeof progress !== 'string' ||
      !name.trim() || name.trim().length > 120 || description.length > 1600 || phase.length > 100) {
    return { error: 'Bitte prüfe die Eingaben und die maximale Textlänge.' }
  }
  if (progress && (!/^\d{1,3}$/.test(progress) || Number(progress) > 100)) {
    return { error: 'Gib eine ganze Zahl zwischen 0 und 100 ein oder lass das Feld leer.' }
  }

  const { data, error } = await client.from('project_public_settings')
    .update({
      name: name.trim(),
      description: description.trim(),
      phase: phase.trim(),
      progress: progress ? Number(progress) : null,
      is_published: values.get('isPublished') === 'on',
    })
    .eq('project_id', projectId).select('is_published').maybeSingle()

  if (error?.code === '42501' || (!error && !data)) {
    return { error: 'Die Projekteinstellungen konnten nicht geändert werden. Lade die Seite neu und prüfe deinen Projektzugriff.' }
  }
  if (error || !data) {
    return { error: 'Die Einstellungen konnten nicht gespeichert werden. Bitte versuche es erneut.' }
  }

  revalidatePath('/')
  revalidatePath('/admin/einstellungen')
  return { success: data.is_published
    ? 'Projekteinstellungen gespeichert. Die Angaben sind auf der Übersicht öffentlich sichtbar.'
    : 'Projekteinstellungen privat gespeichert. Die Angaben bleiben in der öffentlichen Übersicht verborgen.' }
}

export async function inviteAdmin(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const email = values.get('email')
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return { error: 'Bitte gib eine gültige E-Mail-Adresse ein.' }
  }

  const args = { p_project_id: projectId, p_email: email.trim().toLowerCase() }
  const existing = await client.rpc('add_project_admin', args)
  if (existing.error) return { error: 'Der Projektzugriff konnte nicht eingerichtet werden.' }
  if (existing.data === 'already_member') return { success: 'Diese Adresse hat bereits Projektzugriff.' }
  if (existing.data === 'added') {
    revalidatePath('/admin/nutzer')
    return { success: 'Projektzugriff für das vorhandene Konto erteilt. Teile der Person den Anmeldelink mit.' }
  }

  const config = supabaseConfig()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const redirectTo = authConfirmUrl()
  if (!config || !key || !redirectTo) return { error: 'Der Einladungsversand ist noch nicht eingerichtet.' }

  // This privileged client is used only for Auth mail. Membership changes use the caller's session.
  const authAdmin = createClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth.admin

  const { error } = await authAdmin.inviteUserByEmail(args.p_email, { redirectTo })
  if (error && error.code !== 'email_exists' && error.code !== 'user_already_exists') {
    return { error: 'Die Einladung konnte nicht gesendet werden. Prüfe die Mail-Einstellungen oder versuche es später erneut.' }
  }

  const membership = await client.rpc('add_project_admin', args)
  if (membership.error || membership.data === 'missing_account') {
    return { error: 'Der Projektzugriff konnte nicht eingerichtet werden. Prüfe die Adresse und wiederhole die Einladung.' }
  }

  revalidatePath('/admin/nutzer')
  return { success: error
    ? 'Projektzugriff erteilt. Teile der Person den Anmeldelink mit.'
    : 'Einladung gesendet und Projektzugriff hinterlegt.' }
}

export async function removeAdmin(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId, user } = await requireProjectAdmin()
  const userId = values.get('userId')
  if (typeof userId !== 'string' ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(userId) ||
      values.get('confirmRemoval') !== 'on') {
    return { error: 'Bitte bestätige, dass du den Zugriff entziehen möchtest.' }
  }

  const { data, error } = await client.rpc('remove_project_admin', {
    p_project_id: projectId,
    p_user_id: userId,
  })
  if (error) return { error: 'Der Projektzugriff konnte nicht entzogen werden.' }
  if (data === 'last_admin') return { error: 'Mindestens eine bestätigte Admin-Person muss Projektzugriff behalten.' }
  if (data === 'missing_member') return { error: 'Diese Person hat bereits keinen Projektzugriff mehr.' }

  if (userId === user.id) {
    revalidatePath('/admin', 'layout')
  } else {
    revalidatePath('/admin/nutzer')
  }
  return { success: 'Projektzugriff entzogen.' }
}
