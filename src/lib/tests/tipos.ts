/**
 * Tipos del apartado de tests (contrato de la ronda 3).
 *
 * El test de cada tema está en el almacén privado, aparte del tema:
 * `<oposicion>/tests/<slug>.json` (formato 1). Los intentos se guardan en la
 * tabla `test_intentos` (migración 0009).
 */

import type { LetraOpcion, RespuestaIntento, TestModo } from '@/types/database'

export type { TestIntento } from '@/types/database'

export type Letra = LetraOpcion
export const LETRAS: readonly Letra[] = ['a', 'b', 'c', 'd']

export function esLetra(value: unknown): value is Letra {
  return typeof value === 'string' && (LETRAS as readonly string[]).includes(value)
}

export interface OpcionTest {
  letra: Letra
  /** HTML en línea, sin <p> envolvente y sin el prefijo «a) ». */
  html: string
}

/** Una pregunta del test de un tema. */
export interface PreguntaTest {
  /** `<slug>:<10 hex>`; estable aunque cambie el orden. */
  id: string
  /** Posición en el tema (1…N). */
  n: number
  /** HTML de bloque (con <p>), fórmulas ya pasadas por KaTeX. */
  enunciado: string
  /** Siempre las cuatro, a–d y en este orden: NUNCA se barajan. */
  opciones: OpcionTest[]
  respuesta: Letra
  /** HTML de bloque. */
  explicacion: string
}

/** JSON del test de un tema (formato 1). */
export interface TestTema {
  formato: 1
  oposicion: string
  slug: string
  titulo: string
  bloque: string
  numero: number
  actualizado: string | null
  preguntas: PreguntaTest[]
}

export type ModoTest = TestModo
export const MODOS: readonly ModoTest[] = ['tema', 'bloque', 'simulacro', 'fallos']

export function esModo(value: unknown): value is ModoTest {
  return typeof value === 'string' && (MODOS as readonly string[]).includes(value)
}

export const MODO_LABEL: Record<ModoTest, string> = {
  tema: 'Test de tema',
  bloque: 'Test de bloque',
  simulacro: 'Simulacro',
  fallos: 'Repaso de fallos',
}

/** Corrección al responder cada pregunta o al terminar. */
export type Correccion = 'momento' | 'final'

/** Respuesta de una pregunta tal como se guarda en test_intentos (null = en blanco). */
export type RespuestaGuardada = RespuestaIntento

/** Límites de la tabla (CHECK de la migración 0009). */
export const INTENTO_LIMITES = {
  maxPreguntas: 200,
  maxDuracion: 86400,
  maxRespuestasBytes: 64 * 1024,
} as const

/** Slug del tema al que pertenece una pregunta (`<slug>:<hash>`). */
export function slugDePregunta(id: string): string {
  const i = id.indexOf(':')
  return i > 0 ? id.slice(0, i) : ''
}
