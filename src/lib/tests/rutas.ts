import type { Correccion } from './tipos'

/*
 * Rutas del apartado de tests. La web es una exportación estática: los
 * parámetros van en la query, como el visor de temas (?t=).
 */

export function testsHref(oposicion: string): string {
  return `/${oposicion}/tests/`
}

export type PeticionTest =
  | { modo: 'tema'; tema: string }
  | { modo: 'bloque'; bloque: string; n?: number }
  | { modo: 'simulacro' }
  | { modo: 'fallos'; tema?: string; bloque?: string }

export interface OpcionesHref {
  correccion?: Correccion
  enOrden?: boolean
}

export function hacerTestHref(oposicion: string, peticion: PeticionTest, opciones: OpcionesHref = {}): string {
  const q = new URLSearchParams({ modo: peticion.modo })
  if (peticion.modo === 'tema') q.set('t', peticion.tema)
  if (peticion.modo === 'bloque') {
    q.set('b', peticion.bloque)
    if (peticion.n !== undefined) q.set('n', String(peticion.n))
  }
  if (peticion.modo === 'fallos') {
    if (peticion.tema) q.set('t', peticion.tema)
    else if (peticion.bloque) q.set('b', peticion.bloque)
  }
  if (opciones.correccion) q.set('correccion', opciones.correccion)
  if (opciones.enOrden) q.set('orden', 'tema')
  return `/${oposicion}/tests/hacer/?${q.toString()}`
}

export function resultadoHref(oposicion: string, intentoId: number): string {
  return `/${oposicion}/tests/resultado/?id=${intentoId}`
}
