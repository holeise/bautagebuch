export const documentBucket = 'house-documents'
export const documentTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const
export const audioTypes = ['audio/mp4', 'audio/webm', 'audio/ogg', 'audio/mpeg'] as const
export const documentLimit = 12 * 1024 * 1024
export type DocumentMime = typeof documentTypes[number] | typeof audioTypes[number]
export type DocumentOwner = { kind: 'contact' | 'position' | 'meeting'; id: string; entry?: string }
export type ProjectDocument = {
  id: string; project_id: string; contact_id: string | null; position_id: string | null; entry_id: string | null; meeting_id: string | null;
  original_name: string; mime: DocumentMime; bytes: number; state: 'pending' | 'ready'; created_at: string;
}

export function documentPath(project: string, id: string) {
  return `${project}/${id}/document`
}
