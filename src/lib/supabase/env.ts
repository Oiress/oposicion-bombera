// Variables públicas de Supabase.
//
// Se leen con `process.env.NEXT_PUBLIC_…` escrito literalmente para que Next
// pueda incrustarlas en el bundle del cliente al compilar. No importa
// 'server-only' porque también lo usa src/lib/supabase/client.ts.

export type SupabasePublicEnv = {
  url: string
  anonKey: string
}

/** Devuelve la URL y la clave anon, o `null` si falta alguna. */
export function getSupabasePublicEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return null
  return { url, anonKey }
}

/** `true` si están definidas NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY. */
export function isSupabaseConfigured(): boolean {
  return getSupabasePublicEnv() !== null
}

/** Como getSupabasePublicEnv(), pero lanza un error claro si falta alguna variable. */
export function requireSupabasePublicEnv(): SupabasePublicEnv {
  const env = getSupabasePublicEnv()
  if (!env) {
    const missing = [
      !process.env.NEXT_PUBLIC_SUPABASE_URL && 'NEXT_PUBLIC_SUPABASE_URL',
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    ].filter(Boolean)
    throw new Error(
      `Supabase no está configurado: falta ${missing.join(' y ')}. ` +
        'Defínelas en .env.local (ver .env.example) y vuelve a compilar.'
    )
  }
  return env
}
