import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { sessionCookieOptions, supabaseConfig, supabaseFetch } from '@/lib/supabase/config'

export async function proxy(request: NextRequest) {
  const config = supabaseConfig()
  let response = NextResponse.next({ request })
  if (!config || !request.cookies.getAll().some(({ name }) => name.startsWith('sb-'))) {
    return response
  }

  const client = createServerClient(config.url, config.key, {
    cookieOptions: sessionCookieOptions,
    global: { fetch: supabaseFetch },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        values.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        values.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value))
      },
    },
  })
  await client.auth.getClaims()
  return response
}

export const config = { matcher: ['/', '/bautagebuch/:path*', '/galerie', '/admin/:path*', '/login', '/passwort/:path*'] }
