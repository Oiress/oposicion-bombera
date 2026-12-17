import type { OposicionSlug } from '@/lib/oposiciones'
import type { Letra, PreguntaTest, TestTema } from './tipos'

/*
 * Selección de preguntas. Se baraja el ORDEN DE LAS PREGUNTAS, nunca el de
 * las opciones de cada una: las explicaciones citan letras («la b) era…»).
 */

/** Entero al azar en [0, max). */
function azar(max: number): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    // Rechazo para no sesgar el reparto.
    const limite = Math.floor(0x100000000 / max) * max
    let x: number
    do {
      crypto.getRandomValues(buf)
      x = buf[0]
    } while (x >= limite)
    return x % max
  }
  return Math.floor(Math.random() * max)
}

/** Copia barajada (Fisher–Yates). */
export function barajar<T>(lista: readonly T[]): T[] {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = azar(i + 1)
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

/** `n` elementos al azar (todos si hay menos), en orden al azar. */
export function tomarAlAzar<T>(lista: readonly T[], n: number): T[] {
  return barajar(lista).slice(0, Math.max(0, n))
}

// ── Tema ──────────────────────────────────────────────────────────────────────

export function seleccionarTema(test: TestTema, enOrden: boolean): PreguntaTest[] {
  const preguntas = [...test.preguntas].sort((a, b) => a.n - b.n)
  return enOrden ? preguntas : barajar(preguntas)
}

// ── Bloque ────────────────────────────────────────────────────────────────────

/** Cuántas preguntas se pueden pedir en un test de bloque (0 = todas). */
export const BLOQUE_CANTIDADES = [10, 20, 30, 0] as const
export const BLOQUE_CANTIDAD_POR_DEFECTO = 20

export function cantidadBloque(value: string | null): number {
  const n = Number(value)
  return (BLOQUE_CANTIDADES as readonly number[]).includes(n) ? n : BLOQUE_CANTIDAD_POR_DEFECTO
}

/** `n` preguntas al azar entre todas las de los temas del bloque (0 = todas). */
export function seleccionarBloque(tests: TestTema[], n: number): PreguntaTest[] {
  const todas = tests.flatMap((t) => t.preguntas)
  return n > 0 ? tomarAlAzar(todas, n) : barajar(todas)
}

// ── Simulacro ─────────────────────────────────────────────────────────────────

export interface ParteSimulacro {
  etiqueta: string
  /** Slugs de los bloques de los que salen las preguntas. */
  bloques: string[]
  preguntas: number
}

export interface ConfigSimulacro {
  titulo: string
  descripcion: string
  minutos: number
  partes: ParteSimulacro[]
}

/**
 * Simulacro del primer ejercicio por oposición. Consorcio (bases BORM
 * 268/2026): 100 preguntas puntuables, 4 opciones, 120 minutos, sin
 * calculadora; 80 de la Parte General y el Bloque I y 20 del Anexo III. Las
 * 10 de reserva no se simulan, y el Bloque II (oral) no entra.
 */
export const SIMULACROS: Partial<Record<OposicionSlug, ConfigSimulacro>> = {
  consorcio: {
    titulo: 'Simulacro del primer ejercicio',
    descripcion: '100 preguntas en 120 minutos, como el examen: 80 de la Parte General y el Bloque I y 20 del Anexo III.',
    minutos: 120,
    partes: [
      { etiqueta: 'Parte General y Bloque I', bloques: ['general', 'bloque-1'], preguntas: 80 },
      { etiqueta: 'Anexo III', bloques: ['anexo-3'], preguntas: 20 },
    ],
  },
}

export function totalSimulacro(config: ConfigSimulacro): number {
  return config.partes.reduce((s, p) => s + p.preguntas, 0)
}

/**
 * Preguntas del simulacro: de cada parte, las que tocan al azar. Las partes
 * van seguidas (primero la teoría y al final el cálculo), cada una barajada.
 */
export function seleccionarSimulacro(
  config: ConfigSimulacro,
  tests: TestTema[],
  /** Bloque de cada test según el temario (por defecto, el que dice el JSON). */
  bloqueDe: (test: TestTema) => string = (t) => t.bloque,
): PreguntaTest[] {
  return config.partes.flatMap((parte) => {
    const pool = tests.filter((t) => parte.bloques.includes(bloqueDe(t))).flatMap((t) => t.preguntas)
    return tomarAlAzar(pool, parte.preguntas)
  })
}

// ── Fallos ────────────────────────────────────────────────────────────────────

/**
 * Preguntas cuya última respuesta guardada fue errónea o en blanco.
 * `ultimas`: id → última respuesta (null = en blanco). Las que no se han
 * respondido nunca no cuentan.
 */
export function seleccionarFallos(tests: TestTema[], ultimas: Map<string, Letra | null>): PreguntaTest[] {
  const fallos = tests
    .flatMap((t) => t.preguntas)
    .filter((p) => ultimas.has(p.id) && ultimas.get(p.id) !== p.respuesta)
  return barajar(fallos)
}
