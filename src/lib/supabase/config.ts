import 'server-only'

// A dynamic lookup keeps these server-side values out of Next.js build-time inlining.
function runtimeValue(name: string) {
  return process.env[name]?.trim()
}

export function supabaseConfig() {
  const url = runtimeValue('NEXT_PUBLIC_SUPABASE_URL')
  const key = runtimeValue('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')
  return url && key ? { url, key } : null
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
} as const

export const supabaseFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' })
