import 'server-only'
import sharp from 'sharp'
import { privateMediaHeaders } from './private-media-response'

export async function privateThumbnail(request: Request, signedUrl: string) {
  const headers = privateMediaHeaders
  try {
    const source = await fetch(signedUrl, { cache: 'no-store', redirect: 'error', signal: request.signal })
    if (!source.ok || !source.body) return new Response(null, { status: 404, headers })
    const thumbnail = await sharp(Buffer.from(await source.arrayBuffer()), { limitInputPixels: 3_240_000 })
      .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 }).toBuffer()
    return new Response(new Uint8Array(thumbnail), { headers: { ...headers, 'Content-Type': 'image/webp' } })
  } catch {
    return new Response(null, { status: 404, headers })
  }
}
