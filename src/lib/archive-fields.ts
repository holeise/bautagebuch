export type ArchiveKind = 'photo' | 'guest' | 'document'
export type ArchiveState = 'queued' | 'transferring' | 'verified' | 'confirmed' | 'error'
export type ArchiveStorage = 'online' | 'removing' | 'archive_only' | 'restoring'
export const archiveIndicators = ['uploaded', 'waiting', 'unknown', 'error'] as const
export type ArchiveIndicator = typeof archiveIndicators[number]
export type ArchiveCloudUpdate = { id: string; cloud: ArchiveIndicator }
export type ArchiveError = 'download' | 'checksum' | 'disk' | 'conflict' | 'storage'

export type ArchiveSettings = {
  project_id: string; storage_budget_mb: number; photo_quality: number; photo_limit_mb: number; video_limit_mb: number; retention_days: number
}
export type ArchiveClient = {
  id: string; project_id: string; name: string; created_at: string; revoked_at: string | null;
  seen_at: string | null; synced_at: string | null
}
export type ArchiveAsset = {
  id: string; project_id: string; source_kind: ArchiveKind; source_id: string; original_name: string; original_mime: string;
  original_bytes: number; sha256: string | null; eligible: boolean; state: ArchiveState; storage_state: ArchiveStorage;
  copy_path: string | null; cloud_indicator: ArchiveIndicator | null; cloud_checked_at: string | null; attempt_count: number; error_code: ArchiveError | null;
  verified_at: string | null; confirmed_at: string | null; created_at: string;
}
export type ArchiveJob = Pick<ArchiveAsset, 'id' | 'project_id' | 'source_kind' | 'source_id' | 'original_name' | 'original_mime' | 'original_bytes' | 'sha256'> & {
  authorized: true; lease: string; day_date: string | null; day_title: string | null; context: 'day' | 'invoice' | 'meeting' | 'defect';
  proposed_path: string | null;
}
export type ArchiveMaintenance = Pick<ArchiveAsset, 'source_kind' | 'source_id' | 'original_mime' | 'original_bytes'> & { sha256: string; operation: string; lease_ends: string }
export type ArchiveStats = { queued: number; errors: number; archived: number; photos: number; videos: number; archive_bytes: number; uploading: number }

export const archiveDefaults = { storage_budget_mb: 750, photo_quality: 82, photo_limit_mb: 12, video_limit_mb: 40, retention_days: 30 }
export const archiveStateLabels: Record<ArchiveState, string> = {
  queued: 'Archivierung ausstehend', transferring: 'Übertragung läuft', verified: 'Lokale Kopie verifiziert',
  confirmed: 'iCloud-Synchronisierung bestätigt', error: 'Fehler',
}
export const storageStateLabels: Record<ArchiveStorage, string> = {
  online: 'Original verfügbar', removing: 'Bereinigung wird geprüft', archive_only: 'Nur im Archiv', restoring: 'Wiederherstellung läuft',
}
export const archiveErrors: Record<ArchiveError, string> = {
  download: 'Übertragung unterbrochen', checksum: 'Prüfsumme stimmt nicht', disk: 'Zielordner nicht beschreibbar oder Speicher voll',
  conflict: 'Archivpfad enthält eine andere Datei', storage: 'Original im Zwischenspeicher gerade nicht verfügbar',
}
