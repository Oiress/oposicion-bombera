/**
 * Temas generales (azul) y específicos (rojo), según el bloque del temario.
 *
 * Regla por defecto: el bloque con slug `general` es general y el resto,
 * específico. El mapa recoge cada oposición para que una excepción (como la
 * de AENA, donde el bloque «general» se llama `igualdad`) sea una línea.
 */

export type ClaseTema = 'general' | 'especifico'

/** Clase de un elemento del plan: la del tema o, si es texto libre, 'libre'. */
export type ClaseElemento = ClaseTema | 'libre'

export const MAPA_CLASES: Readonly<Record<string, Readonly<Record<string, ClaseTema>>>> = {
  consorcio: {
    general: 'general',
    'bloque-1': 'especifico',
    'bloque-2': 'especifico',
    // Anexo III (conocimientos teórico-prácticos): se planifica con los específicos.
    'anexo-3': 'especifico',
  },
  alicante: {
    general: 'general',
    especifica: 'especifico',
    propios: 'especifico',
  },
  aena: {
    igualdad: 'general',
    'curso-basico': 'especifico',
    oaci: 'especifico',
    ingles: 'especifico',
  },
}

export function claseDeBloque(oposicion: string, bloqueSlug: string | null | undefined): ClaseTema {
  if (!bloqueSlug) return 'especifico'
  return MAPA_CLASES[oposicion]?.[bloqueSlug] ?? (bloqueSlug === 'general' ? 'general' : 'especifico')
}

export const CLASE_LABEL: Record<ClaseElemento, string> = {
  general: 'Tema general',
  especifico: 'Tema específico',
  libre: 'Texto libre',
}
