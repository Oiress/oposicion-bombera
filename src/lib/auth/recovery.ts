/**
 * Tiempo máximo (en segundos) desde que se abrió el enlace de recuperación
 * durante el que se ofrece cambiar la contraseña sin la actual.
 */
export const RECOVERY_MAX_AGE_SECONDS = 15 * 60

/** Margen para relojes un poco adelantados respecto al de Supabase. */
const CLOCK_SKEW_SECONDS = 60

type AmrEntry = { method?: unknown; timestamp?: unknown } | string

/**
 * true si los claims del JWT dicen que la sesión se abrió con el enlace de
 * recuperación (amr con method 'recovery') hace menos de
 * RECOVERY_MAX_AGE_SECONDS. El formato de solo texto (['recovery']) no trae
 * marca de tiempo y no basta.
 */
export function isRecentRecovery(
  claims: { amr?: unknown },
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  const amr = claims.amr
  if (!Array.isArray(amr)) return false
  return (amr as AmrEntry[]).some((entry) => {
    if (typeof entry !== 'object' || entry === null) return false
    if (entry.method !== 'recovery' || typeof entry.timestamp !== 'number') return false
    const age = nowSeconds - entry.timestamp
    return age <= RECOVERY_MAX_AGE_SECONDS && age >= -CLOCK_SKEW_SECONDS
  })
}

/**
 * Claims de un access token, sin verificar la firma. Solo para decidir qué
 * se enseña: quien protege de verdad es Supabase Auth.
 */
export function decodeJwtClaims(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes))
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null
  } catch {
    return null
  }
}
