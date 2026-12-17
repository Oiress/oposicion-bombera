'use client'

import { useEffect, useState } from 'react'
import { errorDetail } from '@/lib/supabase/errors'
import { fetchHistorial, fetchMejoresNotas, type NotaTema } from './intentos'
import type { TestIntento } from './tipos'

/**
 * Mejor nota de cada tema (solo con sesión). null mientras no se sabe, sin
 * sesión o si no se ha podido leer (p. ej. la tabla aún no existe): el
 * temario se ve igual, sin notas.
 */
export function useMejoresNotas(userId: string | null, oposicionId: string | null): Map<number, NotaTema> | null {
  const key = userId && oposicionId ? `${userId}|${oposicionId}` : null
  const [result, setResult] = useState<{ key: string; notas: Map<number, NotaTema> } | null>(null)

  useEffect(() => {
    if (!key || !userId || !oposicionId) return
    let cancelled = false
    fetchMejoresNotas(userId, oposicionId).then(
      (notas) => {
        if (!cancelled) setResult({ key, notas })
      },
      () => {
        // Sin notas el temario se ve igual.
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, userId, oposicionId])

  return key && result?.key === key ? result.notas : null
}

export type HistorialState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; intentos: TestIntento[] }

/** Últimos intentos del usuario en la oposición. */
export function useHistorial(userId: string | null, oposicionId: string | null): HistorialState | null {
  const key = userId && oposicionId ? `${userId}|${oposicionId}` : null
  const [result, setResult] = useState<{ key: string; state: HistorialState } | null>(null)

  useEffect(() => {
    if (!key || !userId || !oposicionId) return
    let cancelled = false
    fetchHistorial(userId, oposicionId).then(
      (intentos) => {
        if (!cancelled) setResult({ key, state: { status: 'ready', intentos } })
      },
      (error: unknown) => {
        if (!cancelled) setResult({ key, state: { status: 'error', message: errorDetail(error) } })
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, userId, oposicionId])

  if (!key) return null
  return result?.key === key ? result.state : { status: 'loading' }
}
