// Validación del parámetro `next` que acompaña a /login, /register y
// /auth/callback/. Las rutas son de la aplicación, sin la subcarpeta
// (basePath): el router de Next la añade al navegar. Solo se acepta una ruta relativa de este mismo sitio: así
// nadie puede usar nuestros enlaces para mandar al usuario a otro dominio
// (open redirect).

/** Después de entrar, por defecto, a elegir oposición. */
export const DEFAULT_AFTER_LOGIN = '/'

/**
 * Devuelve `next` si es una ruta relativa segura (empieza por "/" y no por
 * "//" ni "/\") o `fallback` en cualquier otro caso.
 */
export function safeNextPath(
  next: string | string[] | null | undefined,
  fallback: string = DEFAULT_AFTER_LOGIN
): string {
  const value = Array.isArray(next) ? next[0] : next
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  // Los navegadores ignoran tabuladores y saltos de línea en las URL
  // ("/\t/evil.com" acaba siendo "//evil.com") y tratan "\" como "/".
  if (/[\u0000-\u001F\u007F\\]/.test(value)) return fallback

  // Comprobación final: resuelta contra un origen cualquiera, la ruta no
  // puede cambiar de origen, y la ruta normalizada tampoco puede empezar por
  // "//" ("/a/../..//evil.com" se normaliza a "//evil.com").
  try {
    const base = 'http://localhost'
    const url = new URL(value, base)
    if (url.origin !== base) return fallback
    const normalized = `${url.pathname}${url.search}${url.hash}`
    if (normalized.startsWith('//') || normalized.startsWith('/\\')) return fallback
    return normalized
  } catch {
    return fallback
  }
}

/** Añade `?next=` a una ruta si `next` es distinto del destino por defecto. */
export function withNext(path: string, next: string | null | undefined): string {
  const safe = safeNextPath(next, '')
  if (!safe || safe === DEFAULT_AFTER_LOGIN) return path
  return `${path}?next=${encodeURIComponent(safe)}`
}
