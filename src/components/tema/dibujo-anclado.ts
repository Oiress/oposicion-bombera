/**
 * Trazos de dibujo anclados a un párrafo.
 *
 * Antes cada trazo guardaba sus puntos en píxeles absolutos sobre el tema, y
 * eso solo cuadraba con el mismo ancho de columna. Ahora (modo amplio, barra
 * lateral, añadidos) el texto se recoloca, así que cada trazo nuevo se guarda
 * respecto al bloque (data-pid) en el que empieza:
 *
 *   { tool, color, width, points, pid, bw, bh }
 *
 *   - `pid`: data-pid del bloque;
 *   - `points`: coordenadas respecto a la esquina de ese bloque;
 *   - `bw`, `bh`: ancho y alto del bloque cuando se dibujó.
 *
 * Al pintar, lo que cae dentro del bloque se estira o encoge con él (si el
 * párrafo pasa de 2 a 3 líneas, el subrayado de la 2.ª línea sigue cerca de
 * ella) y lo que sale fuera se desplaza sin deformarse.
 *
 * Compatibilidad: `drawings.strokes` es un jsonb con un array de trazos y solo
 * se comprueba su longitud y tamaño, así que los campos nuevos no necesitan
 * migración. Los trazos antiguos (sin `pid`) se siguen pintando tal cual en
 * modo página, que es donde se dibujaron. En cuanto se dibuja algo en modo
 * página, se anclan también (ver drawing-canvas.tsx).
 */

import type { Stroke } from '@/types/database'

/** Trazo tal como se guarda (los campos de ancla son opcionales: los antiguos no los tienen). */
export type TrazoGuardado = Stroke & { pid?: string; bw?: number; bh?: number }

export type Caja = { x: number; y: number; w: number; h: number }

export type TrazoColocado = {
  trazo: Stroke
  /** Puntos en coordenadas de la capa del dibujo. */
  puntos: Array<{ x: number; y: number }>
  /** Caja que ocupa (con el grosor), para pintar solo en las teselas que toca. */
  caja: { minX: number; minY: number; maxX: number; maxY: number }
}

function redondear(v: number): number {
  return Math.round(v * 10) / 10
}

export function esAntiguo(t: Stroke): boolean {
  return typeof (t as TrazoGuardado).pid !== 'string'
}

/**
 * Ancla un trazo con puntos en coordenadas de la capa al bloque dado. Sin
 * bloque, queda como trazo «antiguo» (absoluto).
 */
export function anclarTrazo(trazo: Stroke, bloque: { pid: string; caja: Caja } | null): TrazoGuardado {
  const { tool, color, width, points } = trazo
  if (!bloque) return { tool, color, width, points }
  const { pid, caja } = bloque
  return {
    tool,
    color,
    width,
    pid,
    bw: redondear(caja.w),
    bh: redondear(caja.h),
    points: points.map((p) => ({ x: redondear(p.x - caja.x), y: redondear(p.y - caja.y) })),
  }
}

/** Dentro de [0, antes] escala al nuevo tamaño; fuera, se desplaza sin deformar. */
function eje(v: number, antes: number, ahora: number): number {
  if (v < 0 || antes <= 0) return v
  if (v > antes) return ahora + (v - antes)
  return (v * ahora) / antes
}

/**
 * Coloca los trazos según la maqueta actual.
 *  - Anclados: respecto a la caja de su bloque; si el bloque no está (o está
 *    oculto), no se pintan (se conservan guardados).
 *  - Antiguos: tal cual, solo si `antiguosVisibles`.
 */
export function colocarTrazos(
  trazos: Stroke[],
  cajaDe: (pid: string) => Caja | null,
  { antiguosVisibles }: { antiguosVisibles: boolean },
): { colocados: TrazoColocado[]; antiguosOcultos: number } {
  const colocados: TrazoColocado[] = []
  let antiguosOcultos = 0
  for (const t of trazos as TrazoGuardado[]) {
    if (!Array.isArray(t.points) || t.points.length < 2) continue
    let puntos: Array<{ x: number; y: number }>
    if (typeof t.pid === 'string') {
      const caja = cajaDe(t.pid)
      if (!caja) continue
      const bw = typeof t.bw === 'number' ? t.bw : caja.w
      const bh = typeof t.bh === 'number' ? t.bh : caja.h
      puntos = t.points.map((p) => ({ x: caja.x + eje(p.x, bw, caja.w), y: caja.y + eje(p.y, bh, caja.h) }))
    } else if (antiguosVisibles) {
      puntos = t.points
    } else {
      antiguosOcultos++
      continue
    }
    const margen = Math.max(t.width || 2, t.tool === 'eraser' ? 20 : 12) / 2 + 2
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const p of puntos) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
    colocados.push({
      trazo: t,
      puntos,
      caja: { minX: minX - margen, minY: minY - margen, maxX: maxX + margen, maxY: maxY + margen },
    })
  }
  return { colocados, antiguosOcultos }
}
