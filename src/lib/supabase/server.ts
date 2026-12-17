import 'server-only'

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from '@/types/database'
import { requireSupabasePublicEnv } from './env'

export async function createSupabaseServerClient() {
  // cookies() va primero: marca la ruta como dinámica antes de que un posible
  // error de configuración se lance durante el prerenderizado del build.
  const cookieStore = await cookies()
  const { url, anonKey } = requireSupabasePublicEnv()

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // The `setAll` method is called from a Server Component.
          // Cookies can only be mutated in proxy, route handlers or server actions.
        }
      },
    },
  })
}

/**
 * Cliente con la clave service_role: se salta RLS. Úsalo solo en código de
 * servidor que no dependa de la entrada del usuario para decidir a qué filas
 * escribe (p. ej. /api/dev/promote o el webhook de Stripe).
 */
export function createSupabaseServiceClient() {
  const { url } = requireSupabasePublicEnv()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) {
    throw new Error(
      'Supabase no está configurado: falta SUPABASE_SERVICE_ROLE_KEY ' +
        '(solo servidor; ver .env.example).'
    )
  }

  return createServerClient<Database>(url, serviceRoleKey, {
    cookies: {
      getAll() {
        return []
      },
      setAll() {},
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}
