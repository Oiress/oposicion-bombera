import { headers } from 'next/headers'

const LOCAL_FALLBACK = 'http://localhost:3000'

function toOrigin(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.origin
  } catch {
    return null
  }
}

/** Origen configurado en NEXT_PUBLIC_SITE_URL, o null si falta o no es válido. */
export function siteOriginFromEnv(): string | null {
  return toOrigin(process.env.NEXT_PUBLIC_SITE_URL)
}

/** URL base para metadataBase: NEXT_PUBLIC_SITE_URL o, si falta, localhost. */
export function metadataBaseUrl(): URL {
  return new URL(siteOriginFromEnv() ?? LOCAL_FALLBACK)
}

/**
 * Origen público del sitio para construir los enlaces de los correos de
 * Supabase. Usa NEXT_PUBLIC_SITE_URL y, si falta, lo deduce de la petición
 * en curso. Supabase solo acepta el redirect si figura en la lista
 * "Redirect URLs" del proyecto; si no, envía al usuario a la "Site URL".
 */
export async function getSiteOrigin(): Promise<string> {
  const fromEnv = siteOriginFromEnv()
  if (fromEnv) return fromEnv

  const h = await headers()
  // En las Server Actions Next ya ha comprobado que Origin coincide con Host.
  const fromOrigin = toOrigin(h.get('origin'))
  if (fromOrigin) return fromOrigin

  const host = h.get('x-forwarded-host') ?? h.get('host')
  if (host) {
    const forwardedProto = h.get('x-forwarded-proto')?.split(',')[0]?.trim()
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
    const proto = forwardedProto || (isLocal ? 'http' : 'https')
    const derived = toOrigin(`${proto}://${host}`)
    if (derived) return derived
  }

  return LOCAL_FALLBACK
}
