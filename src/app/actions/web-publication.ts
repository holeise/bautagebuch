'use server'

import { revalidatePath } from 'next/cache'
import { requireProjectAdmin } from '@/lib/project'
import { isUuid } from '@/lib/journal'
import type { FormState } from '@/lib/form-state'

function refresh() {
  revalidatePath('/')
  revalidatePath('/bautagebuch', 'layout')
  revalidatePath('/galerie')
  revalidatePath('/admin/veroeffentlichung')
}

export async function saveWebMode(_: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  const mode = values.get('mode')
  const confirm = values.get('confirm') === 'on'
  if (mode !== 'private' && mode !== 'public' && mode !== 'mixed') return { error: 'Wähle einen gültigen Modus.' }
  if (mode !== 'private' && !confirm) return { error: 'Bestätige die öffentliche Sichtbarkeit.' }
  const { data, error } = await client.rpc('save_web_mode', {
    p_project: projectId, p_mode: mode, p_home: values.get('home') === 'on',
    p_gallery: values.get('gallery') === 'on', p_confirm: confirm,
  })
  if (!data || error) return { error: 'Der Modus konnte nicht gespeichert werden.' }
  refresh()
  return { success: 'Sichtbarkeit gespeichert.' }
}

export async function shareWebContent(kind: 'day' | 'photo' | 'guest', id: string, share: boolean, _: FormState, values: FormData): Promise<FormState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!isUuid(id) || !['day', 'photo', 'guest'].includes(kind)) return { error: 'Ungültige Freigabe.' }
  const { data, error } = await client.rpc('share_web_content', {
    p_project: projectId, p_kind: kind, p_id: id, p_share: share, p_confirm: values.get('confirm') === 'on',
  })
  if (!data || error) return { error: 'Freigabe konnte nicht geändert werden. Prüfe Modus, Bestätigung und Bautagsfreigabe.' }
  refresh()
  return { success: share ? 'Öffentlich freigegeben.' : 'Öffentliche Freigabe entfernt.' }
}
