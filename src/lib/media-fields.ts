import type { Annotation } from './photo-annotations'

export const originalsBucket = 'house-originals'
export const previewsBucket = 'house-previews'
export const photoLimit = 12 * 1024 * 1024
export const photoTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const
export type PhotoType = typeof photoTypes[number]
export const videoTypes = ['video/mp4', 'video/quicktime'] as const
export const adminVideoLimit = 48 * 1024 * 1024
export type ProjectMediaType = PhotoType | typeof videoTypes[number]
export function isProjectVideo(mime: string): mime is typeof videoTypes[number] {
  return mime === 'video/mp4' || mime === 'video/quicktime'
}
export function projectPreviewFile(mime: string) {
  return mime.startsWith('video/') ? 'preview.mp4' : 'preview.webp'
}
export const acceptedPhotos = photoTypes.join(',') + ',.heic,.heif'
export type MediaStatus = 'pending' | 'ready' | 'original_only'
export type MediaCard = { id: string; day_id: string | null; caption: string; is_cover: boolean; annotations?: Annotation[]; preview_mime?: 'image/webp' | 'video/mp4' }
export type MediaRow = MediaCard & {
  project_id: string
  original_name: string
  original_mime: ProjectMediaType
  resumable: boolean
  original_bytes: number
  preview_bytes: number | null
  status: MediaStatus
  captured_on: string | null
  position: number
  is_published: boolean
  created_at: string
}
