import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { sessionCookieOptions, supabaseConfig } from './config'
import type { Database } from './types'

const serverFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' })

export async function sessionClient() {
  const config = supabaseConfig()
  if (!config) return null

  const cookieStore = await cookies()
  return createServerClient<Database>(config.url, config.key, {
    cookieOptions: sessionCookieOptions,
    global: { fetch: serverFetch },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Server Components cannot write cookies. The proxy refreshes them before rendering.
        }
      },
    },
  })
}

export function publicClient() {
  const config = supabaseConfig()
  if (!config) return null

  return createClient<Database>(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: serverFetch },
  })
}
