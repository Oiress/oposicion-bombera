import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/types/database'
import { requireSupabasePublicEnv } from './env'

export function createSupabaseBrowserClient() {
  const { url, anonKey } = requireSupabasePublicEnv()
  return createBrowserClient<Database>(url, anonKey)
}
