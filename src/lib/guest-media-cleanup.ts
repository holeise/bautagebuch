import 'server-only'
import { randomUUID } from 'node:crypto'
import { guestOriginals, guestPreviews, pathForGuestAsset } from './guest-media-fields'
import { storageService } from './supabase/storage-service'

export async function cleanDetachedGuestMedia(projectId: string | null) {
  const service = storageService()
  if (!service) return { error: 'Der Storage-Dienst ist noch nicht eingerichtet.' }
  const operation = randomUUID()
  const { data, error } = await service.rpc('claim_expired_guest_media', { p_project: projectId, p_operation: operation })
  if (error || !data) return { error: 'Abgelaufene Dateien konnten nicht ermittelt werden.' }
  if (!data.length) return { count: 0 }

  // Supabase remove accepts only named objects. The UUIDs come from the cleanup lease.
  const [originals, previews] = await Promise.all([
    service.storage.from(guestOriginals).remove(data.map((row) => pathForGuestAsset(row.project_id, row.id, 'original'))),
    service.storage.from(guestPreviews).remove(data.map((row) => pathForGuestAsset(row.project_id, row.id, 'preview'))),
  ])
  if (originals.error || previews.error) return { error: 'Ein Teil der Dateien konnte nicht entfernt werden. Versuche es in zehn Minuten erneut.' }
  const completed = await service.rpc('complete_guest_media_cleanup', { p_operation: operation, p_assets: data.map(({ id }) => id) })
  if (completed.error || completed.data === null) return { error: 'Die Bereinigung konnte nicht abgeschlossen werden.' }
  return { count: completed.data }
}
