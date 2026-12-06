import { createHash, timingSafeEqual } from 'node:crypto'
import { cleanDetachedGuestMedia } from '@/lib/guest-media-cleanup'

export const maxDuration = 30

function digest(value: string) {
  return createHash('sha256').update(value).digest()
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const received = request.headers.get('authorization') ?? ''
  if (!secret || secret.length < 32 || !timingSafeEqual(digest(received), digest(`Bearer ${secret}`))) {
    return new Response(null, { status: 404 })
  }
  const result = await cleanDetachedGuestMedia(null)
  return Response.json(result, { status: result.error ? 503 : 200 })
}
