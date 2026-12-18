'use client'

import { create } from 'zustand'
import { useSessionStore } from '@/lib/auth/session'
import { getSupabase } from '@/lib/supabase/client'

// Imágenes privadas de la propia web (bucket recursos-privados, migración
// 0011). No están en el repositorio ni en la web publicada: solo las lee una
// cuenta con sesión no anónima, con una URL firmada que caduca. La URL se
// guarda SOLO en memoria (este store), nunca en localStorage ni en
// sessionStorage, y se olvida al cerrar sesión.

export const BUCKET_RECURSOS = 'recursos-privados'

/** Ilustración de la portada (la sube scripts/subir-recursos.mts). */
export const ILUSTRACION_PORTADA = {
  ruta: 'portada/futura-bombera.webp',
  ancho: 900,
  alto: 1273,
  alt: 'Ilustración: futura bombera estudiando',
} as const

const URL_FIRMADA_SEGUNDOS = 3600
/** Se pide otra URL si a la actual le quedan menos de 5 minutos. */
const MARGEN_MS = 5 * 60 * 1000

export type IlustracionPortada =
  | { userId: string; estado: 'cargando' }
  | { userId: string; estado: 'lista'; url: string; caduca: number }
  /** No existe, no se puede leer o falló la red: se queda el emblema. */
  | { userId: string; estado: 'sin-imagen' }

export const useIlustracionPortada = create<{ actual: IlustracionPortada | null }>(() => ({ actual: null }))

/** Olvida la URL (al cerrar sesión o cambiar de cuenta). */
export function olvidarIlustracionPortada(): void {
  useIlustracionPortada.setState({ actual: null })
}

/** La imagen no se ha podido mostrar con esta URL: se queda el emblema. */
export function marcarIlustracionRota(userId: string, url: string): void {
  const actual = useIlustracionPortada.getState().actual
  if (actual?.userId === userId && actual.estado === 'lista' && actual.url === url) {
    useIlustracionPortada.setState({ actual: { userId, estado: 'sin-imagen' } })
  }
}

/**
 * Pide (si hace falta) la URL firmada de la ilustración para la cuenta
 * `userId`. Nunca lanza: cualquier fallo deja el estado en 'sin-imagen'.
 *
 * Se usa createSignedUrls (con una sola ruta) y no createSignedUrl: si el
 * objeto no existe, la API responde 200 con el error dentro, en vez de un 400
 * que el navegador apuntaría en la consola.
 */
export async function cargarIlustracionPortada(userId: string): Promise<void> {
  const actual = useIlustracionPortada.getState().actual
  if (actual?.userId === userId) {
    if (actual.estado === 'cargando' || actual.estado === 'sin-imagen') return
    if (actual.caduca - Date.now() > MARGEN_MS) return
  }
  useIlustracionPortada.setState({ actual: { userId, estado: 'cargando' } })
  let siguiente: IlustracionPortada = { userId, estado: 'sin-imagen' }
  try {
    const supabase = getSupabase()
    if (supabase) {
      const { data, error } = await supabase.storage
        .from(BUCKET_RECURSOS)
        .createSignedUrls([ILUSTRACION_PORTADA.ruta], URL_FIRMADA_SEGUNDOS)
      const firmada = error ? null : data?.[0]
      if (firmada && !firmada.error && firmada.signedUrl) {
        siguiente = { userId, estado: 'lista', url: firmada.signedUrl, caduca: Date.now() + URL_FIRMADA_SEGUNDOS * 1000 }
      }
    }
  } catch {
    // Sin red o sin servicio: se queda el emblema.
  }
  // Si entretanto ha cambiado la sesión, este resultado ya no vale.
  const ahora = useIlustracionPortada.getState().actual
  if (ahora?.userId === userId && ahora.estado === 'cargando') {
    useIlustracionPortada.setState({ actual: siguiente })
  }
}

// Al cerrar sesión (o pasar a otra cuenta) se olvida la URL, aunque la
// portada no esté abierta.
if (typeof window !== 'undefined') {
  useSessionStore.subscribe((s) => {
    const actual = useIlustracionPortada.getState().actual
    if (actual && (s.status !== 'signed-in' || s.user?.id !== actual.userId)) olvidarIlustracionPortada()
  })
}
