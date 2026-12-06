import 'server-only'

export function authConfirmUrl() {
  try {
    const url = new URL(process.env.APP_ORIGIN ?? '')
    const local = ['localhost', '127.0.0.1'].includes(url.hostname)
    if (
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash
    ) return null
    return new URL('/auth/confirm', url.origin).href
  } catch {
    return null
  }
}
