import type { Annotation } from './photo-annotations'

export const originalsBucket = 'house-originals'
export const previewsBucket = 'house-previews'
export const photoLimit = 12 * 1024 * 1024
export const photoTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const
export type PhotoType = typeof photoTypes[number]
export const acceptedPhotos = photoTypes.join(',') + ',.heic,.heif'
export type MediaStatus = 'pending' | 'ready' | 'original_only'
export type MediaCard = { id: string; day_id: string | null; caption: string; is_cover: boolean; annotations?: Annotation[] }
export type MediaRow = MediaCard & {
  project_id: string
  original_name: string
  original_mime: PhotoType
  original_bytes: number
  preview_bytes: number | null
  status: MediaStatus
  captured_on: string | null
  position: number
  is_published: boolean
  created_at: string
}
