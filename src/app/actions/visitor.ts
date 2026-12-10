'use server'

import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { sharedInviteLink } from '@/lib/shared-invite'
import { appOrigin } from '@/lib/auth-origin'
import { requireProjectAdmin } from '@/lib/project'
import type { FormState } from '@/lib/form-state'

export type InvitationState = FormState & { link?: string }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function expiry(value: FormDataEntryValue | null) {
  if (value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const utc = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(utc.getTime()) || utc.toISOString().slice(0, 10) !== value) return undefined
  // At UTC midnight the Berlin hour is the applicable offset before any DST switch.
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23',
  }).format(utc))
  const berlin = new Date(utc.getTime() - hour * 3600000)
  return berlin.getTime() > Date.now() ? berlin.toISOString() : undefined
}

function generateInvitation(origin: string) {
  const token = randomBytes(32).toString('base64url')
  return {
    link: new URL('/einladung#' + token, origin).href,
    hash: '\\x' + createHash('sha256').update(token).digest('hex'),
  }
}

export async function createInvitation(_: InvitationState, values: FormData): Promise<InvitationState> {
  const { client, projectId } = await requireProjectAdmin()
  const origin = appOrigin()
  if (!origin) return { error: 'Die feste Projektadresse (APP_ORIGIN) fehlt.' }
  const label = values.get('label')
  const scope = values.get('scope')
  const expiresAt = expiry(values.get('expires'))
  const day = values.get('day')
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 100 ||
    (scope !== 'project' && scope !== 'upload' && scope !== 'day') || expiresAt === undefined) {
    return { error: 'Prüfe den Namen, den Zugangsbereich und das Ablaufdatum.' }
  }

  let dayId = null
  if (scope === 'day') {
    if (typeof day !== 'string' || !uuid.test(day)) return { error: 'Wähle einen veröffentlichten Bautag.' }
    const { data } = await client.from('journal_publications').select('day_id')
      .eq('day_id', day).eq('project_id', projectId).maybeSingle()
    if (!data) return { error: 'Der Bautag ist nicht veröffentlicht.' }
    dayId = data.day_id
  }
  const { link, hash } = generateInvitation(origin)
  const { error } = await client.from('visitor_invites').insert({
    project_id: projectId, label: label.trim(), scope, token_hash: hash, expires_at: expiresAt, day_id: dayId,
  })
  if (error) return { error: 'Der Einladungslink konnte nicht erstellt werden.' }
  revalidatePath('/admin/teilen')
  return { link, success: 'Einladungslink erstellt.' }
}

export async function changeInvitation(id: string, _: InvitationState, values: FormData): Promise<InvitationState> {
  const { client, projectId } = await requireProjectAdmin()
  if (!uuid.test(id) || values.get('confirm') !== 'on') return { error: 'Bestätige die Änderung des Zugangs.' }
  const operation = values.get('operation')
  const origin = appOrigin()
  const expiresAt = expiry(values.get('expires'))
  const generated = operation === 'renew' && origin ? generateInvitation(origin) : null
  if (operation !== 'revoke' && !(generated && expiresAt !== undefined)) {
    return { error: 'Prüfe die Projektadresse und das neue Ablaufdatum.' }
  }
  const changes = generated
    ? { token_hash: generated.hash, revoked_at: null, expires_at: expiresAt }
    : { revoked_at: new Date().toISOString() }
  const { data, error } = await client.from('visitor_invites').update(changes)
    .eq('project_id', projectId).eq('id', id).select('id').maybeSingle()
  if (error || !data) return { error: 'Der Zugang konnte nicht geändert werden.' }
  revalidatePath('/admin/teilen')
  return generated
    ? { link: generated.link, success: 'Zugang erneuert. Der alte Link und seine Sitzungen wurden gesperrt.' }
    : { success: 'Der Link und seine Sitzungen wurden gesperrt.' }
}

export async function changeSharedInvitation(_: InvitationState, values: FormData): Promise<InvitationState> {
  const { client, projectId } = await requireProjectAdmin()
  const operation = values.get('operation')
  if (operation !== 'create' && operation !== 'renew' && operation !== 'revoke') return { error: 'Wähle eine Aktion.' }
  if (operation !== 'create' && values.get('confirm') !== 'on') return { error: 'Bestätige die Änderung des Zugangs.' }
  const seed = operation === 'revoke' ? null : randomUUID()
  const generated = seed ? sharedInviteLink(projectId, seed) : null
  if (seed && !generated) return { error: 'Der Besucherlink ist auf dem Server nicht vollständig konfiguriert.' }
  const { data, error } = await client.rpc('manage_shared_invite', {
    p_project: projectId, p_operation: operation, p_seed: seed, p_hash: generated?.hash ?? null,
  })
  if (error || !data) return { error: 'Der gemeinsame Zugang konnte nicht geändert werden. Lade die Seite bei Bedarf neu.' }
  revalidatePath('/admin/teilen')
  return { success: operation === 'revoke' ? 'Der Link und seine Sitzungen wurden gesperrt.' : 'Der gemeinsame Besucherlink ist aktiv.' }
}
