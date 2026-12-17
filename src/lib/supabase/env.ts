// Variables públicas de Supabase.
//
// Se leen con `process.env.NEXT_PUBLIC_…` escrito literalmente para que Next
// las incruste en el código del navegador al compilar. Si faltan, la web se
// compila y se ve igual, pero avisa de que no puede cargar datos ni sesiones.

export type SupabasePublicEnv = {
  url: string
  anonKey: string
}

/** Devuelve la URL y la clave anon, o `null` si falta alguna. */
export function getSupabasePublicEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return null
  return { url: url.replace(/\/+$/, ''), anonKey }
}

/** `true` si están definidas NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY. */
export function isSupabaseConfigured(): boolean {
  return getSupabasePublicEnv() !== null
}
