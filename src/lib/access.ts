import type { createSupabaseServerClient } from '@/lib/supabase/server'
import type { Tema, UserRole } from '@/types/database'

/**
 * Regla ÚNICA de acceso al contenido de los temas.
 *
 * Un tema es accesible si está publicado y además:
 *   - el usuario es premium, o
 *   - el tema está marcado como gratuito (temas.preview_for_free).
 *
 * Toda comprobación de acceso (API del visor, página del tema, contenido MDX)
 * debe pasar por aquí para que no vuelvan a aparecer reglas paralelas.
 */

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>

export type AccessRole = 'guest' | UserRole

export type TemaAccessFields = Pick<Tema, 'published' | 'preview_for_free'>

/** Regla pura: ¿puede `role` ver el tema completo? */
export function hasTemaAccess(role: AccessRole, tema: TemaAccessFields): boolean {
  if (!tema.published) return false
  return role === 'premium' || tema.preview_for_free
}

/** Rol del usuario según su perfil. Si no hay perfil o falla la lectura: 'free'. */
export async function getUserRole(
  supabase: SupabaseServerClient,
  userId: string
): Promise<UserRole> {
  const { data, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle()
  if (error) {
    console.error('[access] error leyendo el rol del perfil', { userId, code: error.code })
  }
  return data?.role === 'premium' ? 'premium' : 'free'
}

export type TemaAccessResult =
  | { ok: true; tema: Pick<Tema, 'id' | 'slug' | 'published' | 'preview_for_free'> }
  | { ok: false; reason: 'not_found' | 'forbidden' | 'error' }

/**
 * Comprueba en la base de datos si `role` puede acceder al tema `temaId`.
 * Los temas no publicados se tratan como inexistentes ('not_found').
 */
export async function checkTemaAccess(
  supabase: SupabaseServerClient,
  temaId: number,
  role: AccessRole
): Promise<TemaAccessResult> {
  const { data: tema, error } = await supabase
    .from('temas')
    .select('id, slug, published, preview_for_free')
    .eq('id', temaId)
    .maybeSingle()

  if (error) {
    console.error('[access] error leyendo el tema', { temaId, code: error.code })
    return { ok: false, reason: 'error' }
  }
  if (!tema || !tema.published) return { ok: false, reason: 'not_found' }
  if (!hasTemaAccess(role, tema)) return { ok: false, reason: 'forbidden' }
  return { ok: true, tema }
}

/** Traduce un fallo de acceso a código HTTP y mensaje genérico para la API. */
export function temaAccessError(reason: 'not_found' | 'forbidden' | 'error'): {
  status: 404 | 403 | 500
  error: string
} {
  switch (reason) {
    case 'not_found':
      return { status: 404, error: 'Tema no encontrado' }
    case 'forbidden':
      return { status: 403, error: 'No tienes acceso a este tema' }
    default:
      return { status: 500, error: 'Error interno del servidor' }
  }
}
