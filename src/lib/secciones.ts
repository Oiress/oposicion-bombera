import type { ComponentType } from 'react'
import {
  BookOpen,
  CalendarDays,
  LayoutGrid,
  ListChecks,
  UserRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { ContadorRepasoSeccion } from '@/components/repaso/contador-repaso'
import type { OposicionSlug } from '@/lib/oposiciones'

/**
 * Registro de las secciones de la barra lateral. Añadir una sección es añadir
 * una línea a SECCIONES; la barra, el cajón del móvil, la sección activa y el
 * cambio de oposición salen de aquí.
 */

/** Lo que recibe el contador de una sección (por ejemplo, pendientes del taller). */
export interface ContadorSeccionProps {
  oposicion: OposicionSlug
}

export interface Seccion {
  /** Identificador estable (también para las claves de React). */
  id: string
  etiqueta: string
  /**
   * Ruta relativa a la oposición, con barra final: '' para el temario,
   * 'tests/' para /<oposicion>/tests/. Las subrutas cuentan como la sección.
   */
  ruta: string
  Icono: LucideIcon
  /** Otras rutas (relativas) que también son esta sección, p. ej. el visor del tema. */
  incluye?: readonly string[]
  /** Si solo existe en algunas oposiciones. Sin esto, en todas. */
  soloEn?: readonly OposicionSlug[]
  /**
   * Contador opcional que llega de fuera. Debe devolver un texto corto (el
   * número, con su explicación en sr-only) o null si no hay nada que contar:
   * la barra lo coloca como píldora (desplegada) o como insignia (plegada).
   */
  Contador?: ComponentType<ContadorSeccionProps>
}

/** Secciones de la oposición, en el orden de la barra. */
export const SECCIONES: readonly Seccion[] = [
  { id: 'temario', etiqueta: 'Temario', ruta: '', Icono: BookOpen, incluye: ['tema/'] },
  { id: 'tests', etiqueta: 'Tests', ruta: 'tests/', Icono: ListChecks },
  { id: 'repaso', etiqueta: 'Taller del repaso', ruta: 'repaso/', Icono: Wrench, Contador: ContadorRepasoSeccion },
  { id: 'planificador', etiqueta: 'Planificador', ruta: 'planificador/', Icono: CalendarDays },
]

/** Enlaces generales del pie de la barra (rutas absolutas, fuera de la oposición). */
export interface EnlaceGeneral {
  id: string
  etiqueta: string
  href: string
  Icono: LucideIcon
}

export const ENLACES_GENERALES: readonly EnlaceGeneral[] = [
  { id: 'oposiciones', etiqueta: 'Mis oposiciones', href: '/', Icono: LayoutGrid },
  { id: 'cuenta', etiqueta: 'Cuenta', href: '/cuenta/', Icono: UserRound },
]

export function seccionDisponible(seccion: Seccion, oposicion: OposicionSlug): boolean {
  return !seccion.soloEn || seccion.soloEn.includes(oposicion)
}

export function seccionesDe(oposicion: OposicionSlug): Seccion[] {
  return SECCIONES.filter((s) => seccionDisponible(s, oposicion))
}

export function hrefSeccion(oposicion: OposicionSlug, seccion: Seccion): string {
  return `/${oposicion}/${seccion.ruta}`
}

/** Parte de la ruta que va detrás de /<oposicion>/ (con barra final), o null si es de otra. */
function rutaRelativa(pathname: string, oposicion: string): string | null {
  const limpia = pathname.endsWith('/') ? pathname : `${pathname}/`
  const prefijo = `/${oposicion}/`
  return limpia.startsWith(prefijo) ? limpia.slice(prefijo.length) : null
}

/**
 * Sección a la que pertenece la ruta actual: la de ruta más larga que la
 * contiene (o que la incluye, como el visor para el temario).
 */
export function seccionActiva(pathname: string, oposicion: OposicionSlug): Seccion | null {
  const resto = rutaRelativa(pathname, oposicion)
  if (resto === null) return null
  let mejor: Seccion | null = null
  let largo = -1
  for (const s of seccionesDe(oposicion)) {
    for (const r of [s.ruta, ...(s.incluye ?? [])]) {
      const coincide = r === '' ? resto === '' : resto.startsWith(r)
      if (coincide && r.length > largo) {
        mejor = s
        largo = r.length
      }
    }
  }
  return mejor
}

/** ¿Es la ruta del visor de un tema? (la barra empieza plegada ahí). */
export function esVisorTema(pathname: string, oposicion: OposicionSlug): boolean {
  return rutaRelativa(pathname, oposicion)?.startsWith('tema/') ?? false
}

/**
 * Adónde lleva cambiar de oposición: a la misma sección de la otra si existe;
 * si no (o si se está en un tema, que es de una sola oposición), a su temario.
 */
export function hrefEnOtraOposicion(
  pathname: string,
  actual: OposicionSlug,
  destino: OposicionSlug,
): string {
  const seccion = seccionActiva(pathname, actual)
  if (!seccion || !seccionDisponible(seccion, destino)) return `/${destino}/`
  return hrefSeccion(destino, seccion)
}
