import type { Tema, UserRole } from '@/types/database'

/**
 * Regla de acceso al contenido de los temas, la misma que aplica en Supabase
 * la función `puede_leer_tema(tema_id)` (almacén y tablas del visor):
 *
 * Un tema es legible si está publicado y además:
 *   - el usuario es premium, o
 *   - el tema está marcado como gratuito (temas.preview_for_free).
 *
 * En la web solo sirve para avisar antes de intentar descargar: quien decide
 * de verdad es Supabase (RLS y políticas del almacén).
 */

export type AccessRole = 'guest' | UserRole

export type TemaAccessFields = Pick<Tema, 'published' | 'preview_for_free'>

/** Regla pura: ¿puede `role` ver el tema completo? */
export function hasTemaAccess(role: AccessRole, tema: TemaAccessFields): boolean {
  if (!tema.published) return false
  return role === 'premium' || tema.preview_for_free
}
