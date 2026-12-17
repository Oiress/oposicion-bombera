import { Flame, Plane, Waves, type LucideIcon } from 'lucide-react'
import type { OposicionSlug } from '@/lib/oposiciones'

/**
 * Presentación de cada oposición: nombre en la tarjeta, organismo abreviado e
 * icono. El color de acento sale de data-oposicion (ver globals.css).
 */
export interface IdentidadOposicion {
  /** Nombre en mayúsculas de la tarjeta y de los kickers. */
  corto: string
  /** Organismo, abreviado para la tarjeta. */
  organismo: string
  /** Icono de la tarjeta cuando no hay logotipo en public/logos/. */
  Icono: LucideIcon
  /** Texto alternativo del logotipo del cuerpo. */
  logoAlt: string
}

export const IDENTIDAD: Record<OposicionSlug, IdentidadOposicion> = {
  consorcio: {
    corto: 'Consorcio',
    organismo: 'CEIS Región de Murcia',
    Icono: Flame,
    logoAlt: 'Logotipo del CEIS Región de Murcia',
  },
  alicante: {
    corto: 'Alicante',
    organismo: 'Consorcio Provincial de Bomberos de Alicante',
    Icono: Waves,
    logoAlt: 'Logotipo del Consorcio Provincial de Bomberos de Alicante',
  },
  aena: {
    corto: 'AENA',
    organismo: 'SSEI · Aeropuertos',
    Icono: Plane,
    logoAlt: 'Logotipo de Aena',
  },
}
