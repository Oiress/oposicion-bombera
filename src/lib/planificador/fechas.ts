import type { FechaISO } from './tipos'

/**
 * Fechas del planificador: días sin hora ('AAAA-MM-DD', la columna `date`).
 *
 * Nunca se convierten a medianoche local ni se leen con `new Date('AAAA-MM-DD')`
 * (eso es medianoche UTC, que en Madrid o en América cae otro día). Toda la
 * aritmética se hace con los componentes año, mes y día en UTC, que no tiene
 * horario de verano; solo «hoy» se lee del reloj local de la usuaria.
 *
 * Las semanas van de lunes a domingo.
 */

export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const

/** Lunes = 0 … domingo = 6. */
export const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const
export const DIAS_SEMANA_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'] as const
/** Iniciales del calendario de pared español (X para el miércoles). */
export const DIAS_SEMANA_INICIAL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const

const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/

const dos = (n: number) => String(n).padStart(2, '0')

/** ¿Es 'AAAA-MM-DD' y un día que existe? */
export function esFechaValida(valor: unknown): valor is FechaISO {
  if (typeof valor !== 'string') return false
  const m = RE_FECHA.exec(valor)
  if (!m) return false
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (mes < 1 || mes > 12 || d < 1) return false
  return d <= diasDelMes(a, mes)
}

/** Componentes de una fecha (mes de 1 a 12). Lanza si no es válida. */
export function partes(fecha: FechaISO): { anio: number; mes: number; dia: number } {
  const m = RE_FECHA.exec(fecha)
  if (!m) throw new Error(`Fecha no válida: ${fecha}`)
  return { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) }
}

/** Compone 'AAAA-MM-DD'. Normaliza desbordes (día 32 → mes siguiente) en UTC. */
export function componerFecha(anio: number, mes: number, dia: number): FechaISO {
  const d = new Date(Date.UTC(anio, mes - 1, dia))
  // Date.UTC trata los años 0-99 como 1900-1999.
  if (anio >= 0 && anio < 100) d.setUTCFullYear(anio)
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`
}

export function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate()
}

/** Hoy según el reloj y la zona horaria del navegador. */
export function hoy(ahora: Date = new Date()): FechaISO {
  return componerFecha(ahora.getFullYear(), ahora.getMonth() + 1, ahora.getDate())
}

export function sumarDias(f: FechaISO, n: number): FechaISO {
  const { anio, mes, dia } = partes(f)
  return componerFecha(anio, mes, dia + n)
}

/** Suma meses; si el día no existe en el mes de destino, el último del mes. */
export function sumarMeses(f: FechaISO, n: number): FechaISO {
  const { anio, mes, dia } = partes(f)
  const total = anio * 12 + (mes - 1) + n
  const a = Math.floor(total / 12)
  const m = (total % 12) + 1
  return componerFecha(a, m, Math.min(dia, diasDelMes(a, m)))
}

/** Lunes = 0 … domingo = 6. */
export function diaDeLaSemana(f: FechaISO): number {
  const { anio, mes, dia } = partes(f)
  return (new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay() + 6) % 7
}

export function inicioSemana(f: FechaISO): FechaISO {
  return sumarDias(f, -diaDeLaSemana(f))
}

export function finSemana(f: FechaISO): FechaISO {
  return sumarDias(inicioSemana(f), 6)
}

export function inicioMes(f: FechaISO): FechaISO {
  const { anio, mes } = partes(f)
  return componerFecha(anio, mes, 1)
}

export function finMes(f: FechaISO): FechaISO {
  const { anio, mes } = partes(f)
  return componerFecha(anio, mes, diasDelMes(anio, mes))
}

/** Días entre dos fechas (b − a). */
export function diasEntre(a: FechaISO, b: FechaISO): number {
  const pa = partes(a)
  const pb = partes(b)
  return Math.round((Date.UTC(pb.anio, pb.mes - 1, pb.dia) - Date.UTC(pa.anio, pa.mes - 1, pa.dia)) / 86_400_000)
}

/** Los 7 días de la semana de `f`, de lunes a domingo. */
export function diasDeLaSemana(f: FechaISO): FechaISO[] {
  const lunes = inicioSemana(f)
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i))
}

/**
 * Rejilla del mes de `f`: semanas completas (de lunes a domingo) desde la que
 * contiene el día 1 hasta la que contiene el último. 4 a 6 semanas.
 */
export function semanasDelMes(f: FechaISO): FechaISO[][] {
  const primero = inicioSemana(inicioMes(f))
  const ultimo = finSemana(finMes(f))
  const semanas: FechaISO[][] = []
  for (let lunes = primero; lunes <= ultimo; lunes = sumarDias(lunes, 7)) {
    semanas.push(diasDeLaSemana(lunes))
  }
  return semanas
}

export function mismoMes(a: FechaISO, b: FechaISO): boolean {
  return a.slice(0, 7) === b.slice(0, 7)
}

/** Fecha dentro de [min, max] (comparación de texto: vale para 'AAAA-MM-DD'). */
export function limitarFecha(f: FechaISO, min: FechaISO, max: FechaISO): FechaISO {
  return f < min ? min : f > max ? max : f
}

// ── Textos en español ────────────────────────────────────────────────────────

/** «diciembre de 2026» */
export function textoMes(f: FechaISO): string {
  const { anio, mes } = partes(f)
  return `${MESES[mes - 1]} de ${anio}`
}

/** «Diciembre de 2026» */
export function tituloMes(f: FechaISO): string {
  const t = textoMes(f)
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** «miércoles, 17 de diciembre de 2026» */
export function textoLargo(f: FechaISO): string {
  const { anio, mes, dia } = partes(f)
  return `${DIAS_SEMANA[diaDeLaSemana(f)]}, ${dia} de ${MESES[mes - 1]} de ${anio}`
}

/** «mié 17 dic» */
export function textoCorto(f: FechaISO): string {
  const { mes, dia } = partes(f)
  return `${DIAS_SEMANA_CORTOS[diaDeLaSemana(f)]} ${dia} ${MESES[mes - 1].slice(0, 3)}`
}

/** «17 de diciembre» */
export function textoDiaMes(f: FechaISO): string {
  const { mes, dia } = partes(f)
  return `${dia} de ${MESES[mes - 1]}`
}

/** «del 14 al 20 de diciembre de 2026», «del 29 de diciembre al 4 de enero de 2027»… */
export function textoSemana(f: FechaISO): string {
  const a = partes(inicioSemana(f))
  const b = partes(finSemana(f))
  if (a.anio !== b.anio) {
    return `del ${a.dia} de ${MESES[a.mes - 1]} de ${a.anio} al ${b.dia} de ${MESES[b.mes - 1]} de ${b.anio}`
  }
  if (a.mes !== b.mes) return `del ${a.dia} de ${MESES[a.mes - 1]} al ${b.dia} de ${MESES[b.mes - 1]} de ${b.anio}`
  return `del ${a.dia} al ${b.dia} de ${MESES[b.mes - 1]} de ${b.anio}`
}
