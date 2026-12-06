import 'server-only'
import { createHash, createHmac } from 'node:crypto'
import { appOrigin } from './auth-origin'

export function sharedInviteLink(project: string, seed: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  const origin = appOrigin()
  if (!key || !origin) return null
  // Derive a reusable token without persisting it. This key is never used to query the database here.
  const token = createHmac('sha256', key).update(`casa-shared-visit:v1:${project}:${seed}`).digest('base64url')
  return {
    link: new URL('/einladung#' + token, origin).href,
    hash: '\\x' + createHash('sha256').update(token).digest('hex'),
  }
}
