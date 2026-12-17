import { createBrowserClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { BASE_PATH } from '@/lib/site'
import { getSupabasePublicEnv } from './env'

// La web es estática: Supabase solo se usa desde el navegador, con la clave
// anon. Toda la seguridad la ponen las políticas RLS y las del almacén.

export type BrowserSupabase = SupabaseClient<Database>

let client: BrowserSupabase | null = null

/**
 * Cliente de Supabase del navegador (único por pestaña), o null si faltan las
 * variables o si se llama fuera del navegador (al prerenderizar en el build).
 *
 * - Flujo PKCE: los enlaces de los correos vuelven con ?code= y se canjean en
 *   esta misma pestaña/navegador.
 * - detectSessionInUrl desactivado: el canje lo hacen a mano /auth/callback/ y
 *   /restablecer-contrasena/ (src/lib/auth/email-link.ts), para controlar los
 *   errores y adónde se va después.
 * - La sesión se guarda en cookies del navegador limitadas a la subcarpeta de
 *   la web, para no compartirlas con otras webs del mismo dominio de Pages.
 */
export function getSupabase(): BrowserSupabase | null {
  if (typeof window === 'undefined') return null
  if (client) return client
  const env = getSupabasePublicEnv()
  if (!env) return null
  client = createBrowserClient<Database>(env.url, env.anonKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: false },
    cookieOptions: { path: BASE_PATH || '/', sameSite: 'lax', secure: window.location.protocol === 'https:' },
  })
  return client
}

// ── Guardado con keepalive (al ocultar o cerrar la página) ────────────────────

/** Token de la sesión actual, para el cliente de keepalive (lo fija la sesión). */
let currentAccessToken: string | null = null

export function setKeepaliveAccessToken(token: string | null): void {
  currentAccessToken = token
}

let keepaliveClient: BrowserSupabase | null = null

/**
 * Cliente para los guardados de última hora (ver unload-saver): mismo
 * proyecto, pero con un `fetch` propio que añade `keepalive: true`, para que
 * la petición sobreviva al cierre de la pestaña.
 *
 * No comparte la sesión del cliente principal: usa el último token conocido
 * (setKeepaliveAccessToken) mediante la opción `accessToken`. Así la petición
 * sale en la misma tarea del evento pagehide/visibilitychange, sin esperar a
 * los bloqueos ni al almacenamiento de la sesión (que podrían no terminar
 * antes de que el navegador cierre la página).
 */
export function getKeepaliveSupabase(): BrowserSupabase | null {
  if (typeof window === 'undefined') return null
  if (keepaliveClient) return keepaliveClient
  const env = getSupabasePublicEnv()
  if (!env) return null
  keepaliveClient = createClient<Database>(env.url, env.anonKey, {
    accessToken: async () => currentAccessToken,
    global: {
      fetch: (input, init) => fetch(input, { ...init, keepalive: true }),
    },
  })
  return keepaliveClient
}
