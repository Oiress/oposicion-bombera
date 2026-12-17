// Configuración pública del sitio. Todo sale de variables NEXT_PUBLIC_*, que
// Next incrusta en el código al compilar (por eso se leen escritas
// literalmente): si cambian, hay que volver a compilar.

const LOCAL_FALLBACK = 'http://localhost:3000'

function cleanUrl(value: string | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    // Origen + ruta (la web puede vivir en una subcarpeta), sin barra final.
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/**
 * URL pública de la raíz de la web, sin barra final y con la subcarpeta
 * incluida (p. ej. https://usuario.github.io/oposicion-bombera). Es la base de
 * los enlaces de los correos de Supabase Auth. null si falta o no es válida.
 */
export function siteUrl(): string | null {
  return cleanUrl(process.env.NEXT_PUBLIC_SITE_URL)
}

/** URL base para metadataBase (Open Graph): la del sitio o, si falta, localhost. */
export function metadataBaseUrl(): URL {
  return new URL(`${siteUrl() ?? LOCAL_FALLBACK}/`)
}

/** Subcarpeta de la web ("/oposicion-bombera" en Pages, "" en local). */
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '')

/**
 * Registro de cuentas nuevas. Hoy está cerrado (solo hay una cuenta, creada a
 * mano en Supabase, y el registro también está desactivado en Supabase Auth).
 * Para abrirlo en el futuro: NEXT_PUBLIC_REGISTRO_ABIERTO=true y activar el
 * registro en Supabase.
 */
export const REGISTRO_ABIERTO = process.env.NEXT_PUBLIC_REGISTRO_ABIERTO === 'true'

/**
 * URL absoluta de una ruta de la web para los correos (p. ej.
 * "/restablecer-contrasena/"), o null si no hay URL pública configurada.
 */
export function absoluteUrl(path: string): string | null {
  const base = siteUrl()
  if (!base) return null
  return `${base}${path.startsWith('/') ? path : `/${path}`}`
}
