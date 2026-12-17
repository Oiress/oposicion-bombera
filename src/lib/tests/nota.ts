import type { Letra, PreguntaTest } from './tipos'

/*
 * Cálculo de la nota, como en el primer ejercicio (bases del Consorcio):
 *   Netas = A − E/3 (las blancas no restan)
 *   Nota  = max(0, Netas) / total × 10, con 2 decimales.
 * En el simulacro (100 preguntas) eso es Netas / 10. Hace falta un 5.
 */

export const NOTA_APTO = 5
/** Cada error resta un tercio de acierto. */
export const PENALIZACION = 3

export interface Recuento {
  total: number
  aciertos: number
  errores: number
  blancos: number
  /** A − E/3, con 2 decimales. */
  netas: number
  /** 0–10, con 2 decimales. */
  nota: number
}

/** Redondeo a 2 decimales (el de numeric(6,2) y numeric(4,2)). */
export function redondear2(x: number): number {
  return Math.round((x + Number.EPSILON) * 100) / 100
}

export function calcularNota(aciertos: number, errores: number, total: number): { netas: number; nota: number } {
  const netas = aciertos - errores / PENALIZACION
  const nota = total > 0 ? (Math.max(0, netas) / total) * 10 : 0
  return { netas: redondear2(netas), nota: Math.min(10, redondear2(nota)) }
}

export type Veredicto = 'acierto' | 'error' | 'blanco'

export function veredicto(pregunta: Pick<PreguntaTest, 'respuesta'>, elegida: Letra | null | undefined): Veredicto {
  if (!elegida) return 'blanco'
  return elegida === pregunta.respuesta ? 'acierto' : 'error'
}

export function recontar(preguntas: PreguntaTest[], respuestas: Record<string, Letra | null | undefined>): Recuento {
  let aciertos = 0
  let errores = 0
  let blancos = 0
  for (const p of preguntas) {
    const v = veredicto(p, respuestas[p.id])
    if (v === 'acierto') aciertos++
    else if (v === 'error') errores++
    else blancos++
  }
  const total = preguntas.length
  return { total, aciertos, errores, blancos, ...calcularNota(aciertos, errores, total) }
}

export function esApto(nota: number): boolean {
  return nota >= NOTA_APTO
}

// ── Formato ───────────────────────────────────────────────────────────────────

const DOS_DECIMALES = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const HASTA_DOS = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })

/** 6,5 → «6,50». */
export function formatoNota(x: number): string {
  return DOS_DECIMALES.format(x)
}

/** 4/3 → «1,33»; 3 → «3». */
export function formatoNumero(x: number): string {
  return HASTA_DOS.format(x)
}

/** Segundos → «1 h 05 min», «12 min 30 s» o «45 s». */
export function formatoDuracion(segundos: number | null | undefined): string {
  if (segundos == null || !Number.isFinite(segundos)) return '—'
  const s = Math.max(0, Math.round(segundos))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  if (m > 0) return `${m} min ${String(r).padStart(2, '0')} s`
  return `${r} s`
}

/** Segundos → «1:59:07» o «07:30» (reloj). */
export function formatoReloj(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(r).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
