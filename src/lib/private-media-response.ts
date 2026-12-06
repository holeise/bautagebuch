import 'server-only'

export const privateMediaHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export async function streamPrivateMedia(request: Request, signedUrl: string, mime: string) {
  const headers = privateMediaHeaders
  const range = request.headers.get('range')
  if (range && !/^bytes=(?:\d{1,10}-\d{0,10}|-\d{1,10})$/.test(range)) {
    return new Response(null, { status: 416, headers })
  }
  try {
    const upstream = await fetch(signedUrl, {
      headers: range ? { Range: range } : undefined,
      cache: 'no-store', redirect: 'error', signal: request.signal,
    })
    if (!upstream.ok || !upstream.body) return new Response(null, { status: 404, headers })
    const result = new Headers({ ...headers, 'Content-Type': mime })
    for (const header of ['Accept-Ranges', 'Content-Range', 'Content-Length']) {
      const value = upstream.headers.get(header)
      if (value) result.set(header, value)
    }
    return new Response(upstream.body, { status: upstream.status, headers: result })
  } catch {
    return new Response(null, { status: 404, headers })
  }
}
