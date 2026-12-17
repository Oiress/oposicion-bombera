import 'server-only'

import { NextResponse } from 'next/server'
import { isSupabaseConfigured } from './env'

/** Segundos que se sugiere esperar antes de reintentar (cabecera Retry-After). */
const RETRY_AFTER_SECONDS = '30'

/**
 * 503 genérico para las rutas de la API cuando Supabase no está configurado o
 * no responde. No revela qué falta: el detalle va a los logs del servidor.
 */
export function supabaseUnavailableResponse() {
  return NextResponse.json(
    { error: 'Servicio no disponible temporalmente. Inténtalo de nuevo en unos minutos.' },
    { status: 503, headers: { 'Retry-After': RETRY_AFTER_SECONDS } }
  )
}

let warnedMissingEnv = false

/**
 * Para el principio de cada handler de la API:
 *   const unavailable = supabaseUnavailableUnlessConfigured()
 *   if (unavailable) return unavailable
 * Devuelve null si Supabase está configurado; si no, el 503 genérico (y avisa
 * una vez en los logs), en vez del 500 que daría createSupabaseServerClient().
 */
export function supabaseUnavailableUnlessConfigured(): NextResponse | null {
  if (isSupabaseConfigured()) return null
  if (!warnedMissingEnv) {
    warnedMissingEnv = true
    console.error(
      '[api] Faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY: las rutas de la API responden 503.'
    )
  }
  return supabaseUnavailableResponse()
}
