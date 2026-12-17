/**
 * Tipos y límites de lo que la usuaria añade a un tema (contrato de la ronda 4):
 * textos e imágenes entre los bloques (`insertos`) y su versión de cada
 * mnemotecnia (`ediciones_truco`). Los tipos de las filas son los oficiales de
 * src/types/database.ts (migración 0010).
 */

import type { InsertoAncho } from '@/types/database'

export type {
  EdicionTruco,
  EdicionTrucoNueva,
  Inserto,
  InsertoAncho,
  InsertoCambio,
  InsertoNuevo,
  InsertoTipo,
} from '@/types/database'

export const LIMITES = {
  textoMaxChars: 20_000,
  pieMaxChars: 300,
  maxInsertosPorTema: 300,
  ordenMax: 9_999,
  tituloTrucoMaxChars: 200,
  emojiTrucoMaxChars: 16,
  contenidoTrucoMaxChars: 5_000,
  /** Tope del almacén por fichero. */
  imagenMaxBytes: 3 * 1024 * 1024,
  /** Lado mayor de la imagen reducida, en píxeles. */
  imagenLadoMax: 1600,
  imagenCalidad: 0.85,
  /** Tamaño máximo del fichero original que se intenta reducir. */
  imagenOriginalMaxBytes: 40 * 1024 * 1024,
  /** Validez de las URL firmadas, en segundos. */
  urlFirmadaSegundos: 60 * 60,
  /** data-pid admitido como ancla. */
  anclaMaxChars: 24,
} as const

export const ANCHOS: readonly InsertoAncho[] = ['pequena', 'media', 'completa']

export const ANCHO_ETIQUETA: Record<InsertoAncho, string> = {
  pequena: 'Pequeña',
  media: 'Media',
  completa: 'Completa',
}

/** Bucket privado de las imágenes de la usuaria. */
export const BUCKET_MATERIAL_PERSONAL = 'material-personal'

/** Formato de insertos.ancla_pid (data-pid de los bloques). */
export const FORMATO_ANCLA_PID = /^p-[0-9a-f]{10}(-[0-9]+)?$/

/** Formato de insertos.imagen_path y de las rutas del bucket material-personal. */
export const FORMATO_IMAGEN_PATH =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9]{1,9}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$/

/** Formato de la prop `clave` de cada <Truco>. */
export const CLAVE_TRUCO = /^truco:[0-9a-f]{10}(-\d+)?$/

export function esClaveTruco(value: unknown): value is string {
  return typeof value === 'string' && CLAVE_TRUCO.test(value)
}
