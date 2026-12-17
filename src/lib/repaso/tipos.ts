// Tipos de public.repaso_apartados: los oficiales de src/types/database.ts
// (migración 0010).
export type { NivelApartado, RepasoApartado, RepasoApartadoNuevo, RepasoEstado } from '@/types/database'
import type { NivelApartado } from '@/types/database'

/** Límites de la 0010 (los comprueba también la base de datos). */
export const REPASO_LIMITES = {
  anclaMaxChars: 80,
  tituloMaxChars: 300,
  ordenMax: 9999,
  maxFilasPorUsuaria: 2000,
} as const

/** Formato de los id de encabezado (slugEncabezado en scripts/lib/mdx-tema.mjs). */
export const ANCLA_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function esNivelApartado(n: number): n is NivelApartado {
  return n === 2 || n === 3 || n === 4
}
