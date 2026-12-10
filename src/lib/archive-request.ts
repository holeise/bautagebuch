import 'server-only'

export function archiveToken(request: Request) {
  const header = request.headers.get('authorization')
  return header?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1] ?? null
}

export async function boundedArchiveJson(request: Request, limit: number) {
  const reader = request.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) { await reader.cancel(); return null }
      chunks.push(value)
    }
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch { return null }
  finally { reader.releaseLock() }
}
