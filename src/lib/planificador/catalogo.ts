import type { Temario } from '@/lib/temario'
import { claseDeBloque, type ClaseElemento, type ClaseTema } from './clasificacion'
import type { FechaISO, PlanEstudio } from './tipos'

/** Un tema del temario, tal y como lo usa el planificador. */
export interface TemaPlan {
  id: number
  slug: string
  numero: number
  titulo: string
  bloqueSlug: string
  bloqueTitulo: string
  clase: ClaseTema
}

export interface BloquePlan {
  id: string
  slug: string
  titulo: string
  clase: ClaseTema
  temas: TemaPlan[]
}

export interface CatalogoPlan {
  oposicion: string
  bloques: BloquePlan[]
  temas: Map<number, TemaPlan>
}

/** Temas de la oposición agrupados por bloque, con su clase (general o específico). */
export function catalogoPlan(oposicion: string, temario: Temario): CatalogoPlan {
  const temas = new Map<number, TemaPlan>()
  const bloques: BloquePlan[] = temario.bloques
    .filter((b) => b.temas.length > 0)
    .map((b) => {
      const clase = claseDeBloque(oposicion, b.slug)
      const lista = b.temas.map((t) => {
        const tema: TemaPlan = {
          id: t.id,
          slug: t.slug,
          numero: t.numero,
          titulo: t.titulo,
          bloqueSlug: b.slug,
          bloqueTitulo: b.titulo,
          clase,
        }
        temas.set(t.id, tema)
        return tema
      })
      return { id: b.id, slug: b.slug, titulo: b.titulo, clase, temas: lista }
    })
  return { oposicion, bloques, temas }
}

/** 'general', 'especifico' o 'libre'. Un tema que ya no está en el temario cuenta como específico. */
export function claseDeElemento(elemento: Pick<PlanEstudio, 'tema_id'>, catalogo: CatalogoPlan): ClaseElemento {
  if (elemento.tema_id === null) return 'libre'
  return catalogo.temas.get(elemento.tema_id)?.clase ?? 'especifico'
}

/** Texto principal de un elemento: el título del tema o el texto libre. */
export function tituloDeElemento(elemento: Pick<PlanEstudio, 'tema_id' | 'texto'>, catalogo: CatalogoPlan): string {
  if (elemento.tema_id !== null) {
    return catalogo.temas.get(elemento.tema_id)?.titulo ?? elemento.texto ?? 'Tema que ya no está en el temario'
  }
  return elemento.texto ?? ''
}

export interface Recuento {
  planificados: number
  hechos: number
}

export type Resumen = Record<ClaseElemento, Recuento>

/** Planificados y hechos por clase entre dos fechas (incluidas). */
export function resumenEntre(
  elementos: Iterable<PlanEstudio>,
  desde: FechaISO,
  hasta: FechaISO,
  catalogo: CatalogoPlan,
): Resumen {
  const r: Resumen = {
    general: { planificados: 0, hechos: 0 },
    especifico: { planificados: 0, hechos: 0 },
    libre: { planificados: 0, hechos: 0 },
  }
  for (const e of elementos) {
    if (e.fecha < desde || e.fecha > hasta) continue
    const c = r[claseDeElemento(e, catalogo)]
    c.planificados += 1
    if (e.hecho) c.hechos += 1
  }
  return r
}

export interface CoberturaBloque {
  bloque: BloquePlan
  planificados: number
  total: number
}

/** Por bloque, cuántos de sus temas están planificados al menos una vez. */
export function coberturaPorBloque(catalogo: CatalogoPlan, temasPlanificados: Set<number>): CoberturaBloque[] {
  return catalogo.bloques.map((bloque) => ({
    bloque,
    planificados: bloque.temas.filter((t) => temasPlanificados.has(t.id)).length,
    total: bloque.temas.length,
  }))
}

/** Minúsculas y sin tildes, para buscar. */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Temas que casan con la búsqueda (por título, bloque o «tema 3» / «3»), agrupados por bloque. */
export function buscarTemas(catalogo: CatalogoPlan, consulta: string): BloquePlan[] {
  const q = normalizarBusqueda(consulta)
  if (!q) return catalogo.bloques
  const palabras = q.split(' ')
  return catalogo.bloques
    .map((b) => ({
      ...b,
      temas: b.temas.filter((t) => {
        const texto = normalizarBusqueda(`tema ${t.numero} t${t.numero} ${t.titulo} ${b.titulo}`)
        return palabras.every((p) => (/^\d+$/.test(p) ? new RegExp(`(^|\\D)${p}(\\D|$)`).test(texto) : texto.includes(p)))
      }),
    }))
    .filter((b) => b.temas.length > 0)
}
