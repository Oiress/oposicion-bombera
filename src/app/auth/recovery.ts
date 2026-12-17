import 'server-only'

import { isAuthRetryableFetchError, type JwtPayload } from '@supabase/supabase-js'
import { unstable_rethrow } from 'next/navigation'
import type { createSupabaseServerClient } from '@/lib/supabase/server'
import { withTimeout } from '@/lib/supabase/timeout'

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>

/**
 * Tiempo máximo (en segundos) desde que se abrió el enlace de recuperación
 * durante el que se puede cambiar la contraseña sin la actual.
 */
export const RECOVERY_MAX_AGE_SECONDS = 15 * 60

/** Margen para relojes un poco adelantados respecto al de Supabase. */
const CLOCK_SKEW_SECONDS = 60

export type RecoverySessionResult =
  | { ok: true; userId: string; email: string | null }
  | { ok: false; reason: 'invalid' | 'unavailable' }

/**
 * true si el JWT dice que la sesión se abrió con el enlace de recuperación
 * (amr con method 'recovery') hace menos de RECOVERY_MAX_AGE_SECONDS.
 *
 * Supabase Auth guarda en `amr` cómo y cuándo se autenticó la sesión
 * ([{ method: 'recovery', timestamp: <segundos> }] al canjear el enlace del
 * correo, tanto con ?code= como con ?token_hash=). El formato de solo texto
 * (['recovery']) no trae marca de tiempo y no basta.
 */
export function isRecentRecovery(
  claims: Pick<JwtPayload, 'amr'>,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  const amr = claims.amr
  if (!Array.isArray(amr)) return false
  return amr.some((entry) => {
    if (typeof entry !== 'object' || entry === null) return false
    if (entry.method !== 'recovery' || typeof entry.timestamp !== 'number') return false
    const age = nowSeconds - entry.timestamp
    return age <= RECOVERY_MAX_AGE_SECONDS && age >= -CLOCK_SKEW_SECONDS
  })
}

/**
 * Comprueba que la sesión actual viene de un enlace de recuperación reciente.
 * Es la única puerta para cambiar la contraseña sin conocer la actual: una
 * sesión normal (contraseña, ordenador compartido, cookie robada…) no vale.
 * getClaims() verifica la firma del JWT (o pregunta a Supabase si es HS256).
 */
export async function getRecentRecoverySession(
  supabase: SupabaseServerClient
): Promise<RecoverySessionResult> {
  let result: Awaited<ReturnType<SupabaseServerClient['auth']['getClaims']>>
  try {
    result = await withTimeout(supabase.auth.getClaims(), '[auth] getClaims (recuperación)')
  } catch (error) {
    // Deja pasar los errores internos de Next (p. ej. el de cookies() al prerenderizar).
    unstable_rethrow(error)
    console.error('[auth] No se pudo comprobar la sesión de recuperación:', error)
    return { ok: false, reason: 'unavailable' }
  }

  const { data, error } = result
  if (isAuthRetryableFetchError(error)) {
    console.error('[auth] Supabase no responde al comprobar la sesión de recuperación:', error.message)
    return { ok: false, reason: 'unavailable' }
  }
  if (error || !data) return { ok: false, reason: 'invalid' }
  const { claims } = data
  if (!claims.sub || !isRecentRecovery(claims)) return { ok: false, reason: 'invalid' }
  return { ok: true, userId: claims.sub, email: claims.email ?? null }
}
