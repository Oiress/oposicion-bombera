'use client'

import { useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/lib/supabase/env'
import { errorDetail } from '@/lib/supabase/errors'
import { fetchTemario, type Temario } from '@/lib/temario'

export type TemarioState =
  | { status: 'loading' }
  | { status: 'unconfigured' }
  /** La oposición aún no está en la base de datos. */
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; temario: Temario }

/**
 * Temario de una oposición pedido desde el navegador. `reload` (un número que
 * se incrementa) vuelve a pedirlo, p. ej. con un botón de reintentar.
 */
export function useTemario(slug: string, reload = 0): TemarioState {
  const configured = isSupabaseConfigured()
  const key = `${slug}:${reload}`
  const [result, setResult] = useState<{ key: string; state: TemarioState } | null>(null)

  useEffect(() => {
    if (!configured) return
    let cancelled = false
    fetchTemario(slug).then(
      (temario) => {
        if (cancelled) return
        setResult({
          key,
          state: temario ? { status: 'ready', temario } : { status: 'missing' },
        })
      },
      (error: unknown) => {
        if (!cancelled) setResult({ key, state: { status: 'error', message: errorDetail(error) } })
      },
    )
    return () => {
      cancelled = true
    }
  }, [slug, key, configured])

  if (!configured) return { status: 'unconfigured' }
  return result?.key === key ? result.state : { status: 'loading' }
}
