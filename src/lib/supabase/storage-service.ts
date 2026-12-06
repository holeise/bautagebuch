import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { supabaseConfig, supabaseFetch } from './config'
import type { Database } from './types'

export function storageService() {
  const config = supabaseConfig()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!config || !key) return null
  return createClient<Database>(config.url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: supabaseFetch },
  })
}
