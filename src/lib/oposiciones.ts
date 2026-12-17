import type { OposicionEstado } from '@/types/database'

/**
 * Oposiciones de la web. La lista es fija en el código porque cada una genera
 * sus páginas estáticas al compilar (/consorcio/, /alicante/, /aena/). Los
 * bloques y temas de cada una se piden a Supabase desde el navegador, de modo
 * que un tema nuevo no obliga a recompilar.
 */
export interface OposicionInfo {
  slug: OposicionSlug
  /** Nombre corto para la interfaz. */
  nombre: string
  /** Organismo convocante. */
  organismo: string
  descripcion: string
  estado: OposicionEstado
}

export const OPOSICION_SLUGS = ['consorcio', 'alicante', 'aena'] as const
export type OposicionSlug = (typeof OPOSICION_SLUGS)[number]

export const OPOSICIONES: readonly OposicionInfo[] = [
  {
    slug: 'consorcio',
    nombre: 'Consorcio (CEIS Murcia)',
    organismo: 'Consorcio de Extinción de Incendios y Salvamento de la Región de Murcia',
    descripcion: 'Bombero/a del CEIS Murcia: temario general, bloques específicos y anexo.',
    estado: 'activa',
  },
  {
    slug: 'alicante',
    nombre: 'Alicante',
    organismo: 'Consorcio Provincial de Bomberos de Alicante',
    descripcion: 'Bombero/a del Consorcio Provincial de Alicante.',
    estado: 'en_preparacion',
  },
  {
    slug: 'aena',
    nombre: 'AENA',
    organismo: 'Aena (Salvamento y Extinción de Incendios en aeropuertos)',
    descripcion: 'Bombero/a de aeropuerto (SEI) de Aena.',
    estado: 'en_preparacion',
  },
]

export function isOposicionSlug(value: unknown): value is OposicionSlug {
  return typeof value === 'string' && (OPOSICION_SLUGS as readonly string[]).includes(value)
}

export function getOposicion(slug: string): OposicionInfo | null {
  return OPOSICIONES.find((o) => o.slug === slug) ?? null
}

export const ESTADO_LABEL: Record<OposicionEstado, string> = {
  activa: 'Disponible',
  en_preparacion: 'En preparación',
}

/** Clave de localStorage con la última oposición elegida. */
export const ULTIMA_OPOSICION_KEY = 'ultima-oposicion'

/** Ruta del visor de un tema (una sola página por oposición; el tema va en ?t=). */
export function temaHref(oposicion: string, temaSlug: string): string {
  return `/${oposicion}/tema/?t=${encodeURIComponent(temaSlug)}`
}
