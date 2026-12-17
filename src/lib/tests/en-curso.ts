import { esLetra, esModo, type Correccion, type Letra, type ModoTest } from './tipos'

/*
 * Test en curso, guardado en el navegador (localStorage) para que una recarga
 * o un corte no hagan perder un simulacro. Solo guarda ids y respuestas: el
 * texto de las preguntas se vuelve a descargar del almacén al reanudar.
 * Va ligado al usuario: con otra sesión no se ve.
 */

/** Prefijo de las claves de localStorage de los tests a medias (ver datos-locales.ts). */
export const PREFIJO_EN_CURSO = 'tests:en-curso:'
const PREFIJO = PREFIJO_EN_CURSO
const VERSION = 1

export interface TestEnCurso {
  v: typeof VERSION
  userId: string
  oposicion: string
  /** Identifica el test: «tema:<slug>», «bloque:<slug>», «simulacro», «fallos»… */
  clave: string
  modo: ModoTest
  temaSlug: string | null
  bloqueSlug: string | null
  titulo: string
  /** Preguntas, en el orden en que se presentan. */
  ids: string[]
  /** id → letra; null o ausente = en blanco. */
  respuestas: Record<string, Letra | null>
  /** Marcadas para revisar. */
  marcadas: string[]
  /** Índice de la pregunta a la vista. */
  actual: number
  correccion: Correccion
  /** Hora de inicio (ms). */
  inicio: number
  /** Hora límite (ms) del simulacro; null sin límite. */
  limite: number | null
  /** Hora en que se terminó (ms) si está pendiente de guardar. */
  terminado: number | null
}

export function claveTest(modo: ModoTest, temaSlug: string | null, bloqueSlug: string | null): string {
  if (modo === 'tema') return `tema:${temaSlug ?? ''}`
  if (modo === 'bloque') return `bloque:${bloqueSlug ?? ''}`
  if (modo === 'fallos') return temaSlug ? `fallos:tema:${temaSlug}` : bloqueSlug ? `fallos:bloque:${bloqueSlug}` : 'fallos'
  return 'simulacro'
}

function storageKey(userId: string, oposicion: string, clave: string): string {
  return `${PREFIJO}${userId}:${oposicion}:${clave}`
}

function parse(raw: string | null): TestEnCurso | null {
  if (!raw) return null
  try {
    const s = JSON.parse(raw) as Partial<TestEnCurso>
    if (s.v !== VERSION || typeof s.userId !== 'string' || typeof s.clave !== 'string' || !esModo(s.modo)) return null
    if (!Array.isArray(s.ids) || !s.ids.every((id) => typeof id === 'string')) return null
    const respuestas: Record<string, Letra | null> = {}
    for (const [id, letra] of Object.entries(s.respuestas ?? {})) respuestas[id] = esLetra(letra) ? letra : null
    return {
      v: VERSION,
      userId: s.userId,
      oposicion: String(s.oposicion ?? ''),
      clave: s.clave,
      modo: s.modo,
      temaSlug: typeof s.temaSlug === 'string' ? s.temaSlug : null,
      bloqueSlug: typeof s.bloqueSlug === 'string' ? s.bloqueSlug : null,
      titulo: String(s.titulo ?? ''),
      ids: s.ids,
      respuestas,
      marcadas: Array.isArray(s.marcadas) ? s.marcadas.filter((x) => typeof x === 'string') : [],
      actual: Number.isInteger(s.actual) ? Math.max(0, Math.min(s.ids.length - 1, Number(s.actual))) : 0,
      correccion: s.correccion === 'final' ? 'final' : 'momento',
      inicio: Number(s.inicio) || Date.now(),
      limite: typeof s.limite === 'number' ? s.limite : null,
      terminado: typeof s.terminado === 'number' ? s.terminado : null,
    }
  } catch {
    return null
  }
}

export function leerEnCurso(userId: string, oposicion: string, clave: string): TestEnCurso | null {
  try {
    return parse(window.localStorage.getItem(storageKey(userId, oposicion, clave)))
  } catch {
    return null
  }
}

export function guardarEnCurso(estado: TestEnCurso): void {
  try {
    window.localStorage.setItem(storageKey(estado.userId, estado.oposicion, estado.clave), JSON.stringify(estado))
  } catch {
    // Sin localStorage (modo privado lleno…) el test sigue; solo no se recupera al recargar.
  }
}

export function borrarEnCurso(userId: string, oposicion: string, clave: string): void {
  try {
    window.localStorage.removeItem(storageKey(userId, oposicion, clave))
  } catch {
    // Nada que hacer.
  }
}

/** Tests a medias del usuario en la oposición. */
export function listarEnCurso(userId: string, oposicion: string): TestEnCurso[] {
  const out: TestEnCurso[] = []
  try {
    const prefijo = `${PREFIJO}${userId}:${oposicion}:`
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (!key?.startsWith(prefijo)) continue
      const estado = parse(window.localStorage.getItem(key))
      if (estado) out.push(estado)
    }
  } catch {
    // Sin localStorage, no hay nada a medias.
  }
  return out.sort((a, b) => b.inicio - a.inicio)
}

// ── Test activo en esta pestaña ───────────────────────────────────────────────
// Si la pestaña se recarga a mitad de un test, se sigue sin preguntar; si se
// vuelve otro día (otra pestaña), se pregunta si continuar o empezar otro.

/** Prefijo de las claves de sessionStorage del test activo en la pestaña. */
export const PREFIJO_ACTIVO = 'tests:activo:'
const ACTIVO = PREFIJO_ACTIVO

export function marcarActivo(userId: string, oposicion: string, clave: string): void {
  try {
    window.sessionStorage.setItem(`${ACTIVO}${userId}:${oposicion}:${clave}`, '1')
  } catch {
    // Sin sessionStorage se preguntará al recargar.
  }
}

export function esActivo(userId: string, oposicion: string, clave: string): boolean {
  try {
    return window.sessionStorage.getItem(`${ACTIVO}${userId}:${oposicion}:${clave}`) === '1'
  } catch {
    return false
  }
}

export function desmarcarActivo(userId: string, oposicion: string, clave: string): void {
  try {
    window.sessionStorage.removeItem(`${ACTIVO}${userId}:${oposicion}:${clave}`)
  } catch {
    // Nada que hacer.
  }
}
