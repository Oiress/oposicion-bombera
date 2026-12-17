/**
 * Orden de los insertos dentro de una misma ancla y cálculo de los cambios
 * para colocarlos o moverlos. Funciones puras (sin red).
 */

import { LIMITES, type Inserto } from './tipos'

export function compararInsertos(a: Inserto, b: Inserto): number {
  return a.orden - b.orden || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
}

/** Insertos de una ancla (null = principio del tema), en orden. */
export function insertosDe(insertos: Inserto[], ancla: string | null): Inserto[] {
  return insertos.filter((i) => i.ancla_pid === ancla).sort(compararInsertos)
}

/** `orden` para un inserto nuevo al final de su ancla. */
export function ordenAlFinal(insertos: Inserto[], ancla: string | null): number {
  const lista = insertosDe(insertos, ancla)
  const ultimo = lista[lista.length - 1]
  return Math.min(LIMITES.ordenMax, ultimo ? ultimo.orden + 1 : 0)
}

export interface CambioOrden {
  id: string
  ancla_pid: string | null
  orden: number
}

/**
 * Cambios para dejar el inserto `id` en `ancla`, en la posición `indice`
 * (0 = el primero; Infinity = el último). Renumera 0, 1, 2… los de esa ancla y
 * solo devuelve los que cambian.
 */
export function planColocar(
  insertos: Inserto[],
  id: string,
  ancla: string | null,
  indice: number,
): CambioOrden[] {
  const moviendo = insertos.find((i) => i.id === id)
  if (!moviendo) return []
  const resto = insertosDe(insertos, ancla).filter((i) => i.id !== id)
  const pos = Math.max(0, Math.min(resto.length, indice))
  const nueva = [...resto.slice(0, pos), moviendo, ...resto.slice(pos)]
  const cambios: CambioOrden[] = []
  nueva.forEach((ins, i) => {
    const orden = Math.min(i, LIMITES.ordenMax)
    if (ins.orden !== orden || ins.ancla_pid !== ancla) cambios.push({ id: ins.id, ancla_pid: ancla, orden })
  })
  return cambios
}

/**
 * Subir o bajar un inserto: primero entre los de su misma ancla; si ya es el
 * primero (o el último), pasa al bloque anterior (o siguiente) de `anclas`,
 * que es la lista de anclas visibles en el orden del tema (null = principio).
 */
export function planDesplazar(
  insertos: Inserto[],
  id: string,
  direccion: -1 | 1,
  anclas: (string | null)[],
): CambioOrden[] {
  const ins = insertos.find((i) => i.id === id)
  if (!ins) return []
  const hermanos = insertosDe(insertos, ins.ancla_pid)
  const pos = hermanos.findIndex((i) => i.id === id)
  const destino = pos + direccion
  if (destino >= 0 && destino < hermanos.length) {
    return planColocar(insertos, id, ins.ancla_pid, destino)
  }
  const i = anclas.indexOf(ins.ancla_pid)
  const otra = i === -1 ? undefined : anclas[i + direccion]
  if (otra === undefined) return []
  // Al subir queda el último del bloque anterior; al bajar, el primero del siguiente.
  return planColocar(insertos, id, otra, direccion === -1 ? Infinity : 0)
}
