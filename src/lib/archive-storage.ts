import 'server-only'
import { createHash } from 'node:crypto'
import { documentBucket, documentPath } from './document-fields'
import { guestOriginals, pathForGuestAsset } from './guest-media-fields'
import { originalsBucket } from './media-fields'
import type { ArchiveKind } from './archive-fields'

export const restoreBucket = 'house-restore'
export const archiveDigestPattern = /^[0-9a-f]{64}$/

export function originalLocation(project: string, kind: ArchiveKind, id: string) {
  if (kind === 'document') return { bucket: documentBucket, key: documentPath(project, id) }
  if (kind === 'guest') return { bucket: guestOriginals, key: pathForGuestAsset(project, id, 'original') }
  return { bucket: originalsBucket, key: `${project}/${id}/original` }
}

export function restoreLocation(project: string, id: string, operation: string) {
  return `${project}/${id}/${operation}`
}

export async function hashStoredObject(url: string, expectedBytes: number) {
  const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(35_000) })
  if (!response.ok || !response.body) return null
  let bytes = 0
  const hash = createHash('sha256')
  const reader = response.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > expectedBytes) {
        await reader.cancel()
        return null
      }
      hash.update(value)
    }
  } finally { reader.releaseLock() }
  return bytes === expectedBytes ? hash.digest('hex') : null
}
