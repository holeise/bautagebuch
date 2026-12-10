import { audioTypes } from './document-fields'
import type { Annotation } from './photo-annotations'
import { photoLimit, photoTypes, type PhotoType } from './media-fields'

export const guestOriginals = 'house-guest-originals'
export const guestPreviews = 'house-guest-previews'
export const videoLimit = 40 * 1024 * 1024
export const guestBatchLimit = 120 * 1024 * 1024
export const guestFileCount = 10
export const videoTypes = ['video/mp4', 'video/quicktime'] as const
export const guestVisualTypes = [...photoTypes, ...videoTypes]
export const guestPrivateTypes = ['application/pdf', ...audioTypes] as const
export const guestTypes = [...guestVisualTypes, ...guestPrivateTypes]
export const acceptedGuestMedia = guestVisualTypes.join(',') + ',.heic,.heif,.mov,.mp4'

export type GuestMime = PhotoType | typeof videoTypes[number] | typeof guestPrivateTypes[number]

export function isPrivateGuestAttachment(mime: string): mime is typeof guestPrivateTypes[number] {
  return guestPrivateTypes.some((type) => type === mime)
}
export type GuestState = 'reserved' | 'ready' | 'original_only' | 'invalid' | 'deleting'
export type GuestPreviewMime = 'image/webp' | 'video/mp4'
export type GuestPreview = { id: string; project_id: string; day_id: string; preview_mime: GuestPreviewMime }
export type GuestAsset = {
  id: string; project_id: string; contribution_id: string | null; original_name: string; original_mime: GuestMime;
  original_bytes: number; state: GuestState; preview_mime: GuestPreviewMime | null; preview_bytes: number | null; created_at: string; annotations: Annotation[];
}

export function mediaSizeLimit(mime: GuestMime) {
  return mime.startsWith('video/') ? videoLimit : photoLimit
}

export function pathForGuestAsset(projectId: string, id: string, file: 'original' | 'preview') {
  return `${projectId}/${id}/${file}`
}
