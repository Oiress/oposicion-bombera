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
 * Supabase (confirmación de registro, recuperación de contraseña…). Supabase
 * solo acepta el redirect si figura en la lista "Redirect URLs" del proyecto;
 * si no, envía al usuario a la "Site URL".
 *
 * En producción solo vale NEXT_PUBLIC_SITE_URL: si falta (o no es una URL
 * http/https), devuelve null y quien llama no debe enviar el correo. Nunca se
 * deduce de las cabeceras, porque Host / X-Forwarded-Host las controla quien
 * hace la petición (y una Server Action sin cabecera Origin se salta la
 * comprobación de origen de Next): un atacante podría pedir el correo de
 * recuperación de otra persona con un enlace a su dominio y quedarse con el
 * código. Solo en desarrollo se deduce de la petición, por comodidad.
 */
export async function getSiteOrigin(): Promise<string | null> {
  const fromEnv = siteOriginFromEnv()
  if (fromEnv) return fromEnv

  if (process.env.NODE_ENV === 'production') {
    console.error(
      '[auth] NEXT_PUBLIC_SITE_URL falta o no es una URL http/https válida. ' +
        'En producción es obligatoria para los enlaces de los correos: no se envía el correo.'
    )
    return null
  }

  const h = await headers()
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
