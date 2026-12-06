import 'server-only'
import sharp from 'sharp'
import exifr from 'exifr'
import { isJournalDate } from './journal-fields'
import type { PhotoType } from './media-fields'

const formats: Record<PhotoType, string> = {
  'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heif', 'image/heif': 'heif',
}

export async function makePhotoPreview(source: Buffer, mime: PhotoType, quality = 82) {
  const image = sharp(source, { failOn: 'error', limitInputPixels: 60_000_000 })
  const info = await image.metadata()
  if (info.format !== formats[mime] || !info.width || !info.height || info.width * info.height > 60_000_000) {
    throw new Error('Unsupported picture')
  }
  let date: string | null = null
  try {
    const value = (await exifr.parse(source, { pick: ['DateTimeOriginal'], reviveValues: false }))?.DateTimeOriginal
    if (typeof value === 'string') {
      const iso = value.slice(0, 10).replaceAll(':', '-')
      if (isJournalDate(iso)) date = iso
    }
  } catch {
    // Metadata is optional, including for otherwise valid images.
  }
  try {
    const preview = await image.autoOrient().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality }).toBuffer()
    return { preview, date }
  } catch {
    if (info.format !== 'heif') throw new Error('Unreadable picture')
    return { preview: null, date }
  }
}
