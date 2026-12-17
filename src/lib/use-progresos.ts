'use client'

import { useEffect, useState } from 'react'
import { fetchProgresos, type Temario } from '@/lib/temario'

export type Progresos = Map<number, { scroll_percent: number; aprendido: boolean }>

/**
 * Progreso propio de los temas de un temario (solo con sesión). null mientras
 * no se sabe o si no hay sesión. Lo usan el temario, la Escalera al casco y
 * las tarjetas de la pantalla de inicio.
 */
export function useProgresos(userId: string | null, temario: Temario | null): Progresos | null {
  const ids = temario?.temas.map((t) => t.id) ?? []
  const key = userId && temario ? `${userId}|${temario.oposicion.id}|${ids.join(',')}` : null
  const [result, setResult] = useState<{ key: string; progresos: Progresos } | null>(null)

  useEffect(() => {
    if (!key || !userId) return
    let cancelled = false
    const temaIds = key.split('|')[2].split(',').filter(Boolean).map(Number)
    fetchProgresos(userId, temaIds).then(
      (progresos) => {
        if (!cancelled) setResult({ key, progresos })
      },
      () => {
        // Sin progreso el temario se ve igual; no merece un aviso.
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, userId])

  return key && result?.key === key ? result.progresos : null
}

/** Temas aprendidos de un temario según `progresos`. */
export function contarAprendidos(temario: Temario, progresos: Progresos | null): number {
  if (!progresos) return 0
  return temario.temas.filter((t) => progresos.get(t.id)?.aprendido).length
}
