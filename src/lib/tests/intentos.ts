import { requireUserId } from '@/lib/auth/session'
import { getSupabase } from '@/lib/supabase/client'
import { DataError, unwrap } from '@/lib/supabase/errors'
import { redondear2, type Recuento } from './nota'
import { esLetra, esModo, INTENTO_LIMITES, type Letra, type ModoTest, type RespuestaGuardada, type TestIntento } from './tipos'

function db() {
  const supabase = getSupabase()
  if (!supabase) throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
  return supabase
}

/*
 * Lecturas y escrituras de `test_intentos`. RLS solo deja ver, crear y borrar
 * las filas propias (y crear con tema_id solo si se puede leer el tema); no
 * hay update. Las CHECK de la tabla ponen los límites; aquí se comprueban
 * antes para avisar sin ir a la red.
 */

const RESUMEN_COLUMNS =
  'id, user_id, oposicion_id, modo, tema_id, bloque_id, total, aciertos, errores, blancos, netas, nota, duracion_s, created_at'

function parseRespuestas(value: unknown): RespuestaGuardada[] {
  if (!Array.isArray(value)) return []
  const out: RespuestaGuardada[] = []
  for (const r of value) {
    if (!r || typeof r !== 'object') continue
    const { id, elegida } = r as { id?: unknown; elegida?: unknown }
    if (typeof id !== 'string') continue
    out.push({ id, elegida: esLetra(elegida) ? elegida : null })
  }
  return out
}

/** Normaliza una fila (numeric puede llegar como texto). */
function parseIntento(row: Record<string, unknown>): TestIntento {
  return {
    id: Number(row.id),
    user_id: String(row.user_id ?? ''),
    oposicion_id: String(row.oposicion_id ?? ''),
    modo: esModo(row.modo) ? row.modo : 'tema',
    tema_id: row.tema_id == null ? null : Number(row.tema_id),
    bloque_id: row.bloque_id == null ? null : String(row.bloque_id),
    total: Number(row.total ?? 0),
    aciertos: Number(row.aciertos ?? 0),
    errores: Number(row.errores ?? 0),
    blancos: Number(row.blancos ?? 0),
    netas: Number(row.netas ?? 0),
    nota: Number(row.nota ?? 0),
    duracion_s: row.duracion_s == null ? null : Number(row.duracion_s),
    respuestas: parseRespuestas(row.respuestas),
    created_at: String(row.created_at ?? ''),
  }
}

export interface NuevoIntento {
  oposicionId: string
  modo: ModoTest
  temaId: number | null
  bloqueId: string | null
  recuento: Recuento
  duracionS: number | null
  respuestas: RespuestaGuardada[]
}

/** Guarda un intento terminado. Devuelve su id. */
export async function guardarIntento(intento: NuevoIntento): Promise<number> {
  const userId = requireUserId()
  const { recuento } = intento
  if (recuento.total < 1 || recuento.total > INTENTO_LIMITES.maxPreguntas) {
    throw new DataError('Este test no se puede guardar (número de preguntas fuera de límites).', 'invalid')
  }
  const respuestas = intento.respuestas.slice(0, INTENTO_LIMITES.maxPreguntas)
  if (JSON.stringify(respuestas).length > INTENTO_LIMITES.maxRespuestasBytes) {
    throw new DataError('Las respuestas de este test son demasiado grandes para guardarlas.', 'too_large')
  }
  const duracion =
    intento.duracionS == null ? null : Math.min(INTENTO_LIMITES.maxDuracion, Math.max(0, Math.round(intento.duracionS)))
  const row = unwrap(
    await db()
      .from('test_intentos')
      .insert({
        user_id: userId,
        oposicion_id: intento.oposicionId,
        modo: intento.modo,
        tema_id: intento.modo === 'tema' ? intento.temaId : null,
        bloque_id: intento.modo === 'bloque' ? intento.bloqueId : null,
        total: recuento.total,
        aciertos: recuento.aciertos,
        errores: recuento.errores,
        blancos: recuento.blancos,
        netas: redondear2(recuento.netas),
        nota: redondear2(recuento.nota),
        duracion_s: duracion,
        respuestas,
      })
      .select('id')
      .single(),
  )
  if (!row) throw new DataError('No se ha podido guardar el intento.', 'unknown')
  return Number(row.id)
}

/** Últimos intentos de la oposición (sin las respuestas), del más reciente al más antiguo. */
export async function fetchHistorial(userId: string, oposicionId: string, limite = 30): Promise<TestIntento[]> {
  const rows = unwrap(
    await db()
      .from('test_intentos')
      .select(RESUMEN_COLUMNS)
      .eq('user_id', userId)
      .eq('oposicion_id', oposicionId)
      .order('created_at', { ascending: false })
      .limit(limite),
  )
  return (rows ?? []).map((r) => parseIntento(r as Record<string, unknown>))
}

/** Un intento propio, con sus respuestas (null si no existe o no es tuyo). */
export async function fetchIntento(userId: string, id: number): Promise<TestIntento | null> {
  const row = unwrap(
    await db()
      .from('test_intentos')
      .select(`${RESUMEN_COLUMNS}, respuestas`)
      .eq('user_id', userId)
      .eq('id', id)
      .maybeSingle(),
  )
  return row ? parseIntento(row as Record<string, unknown>) : null
}

export interface NotaTema {
  mejor: number
  intentos: number
}

/** Mejor nota (y número de intentos) de cada tema en los tests de tema. */
export async function fetchMejoresNotas(userId: string, oposicionId: string): Promise<Map<number, NotaTema>> {
  const rows = unwrap(
    await db()
      .from('test_intentos')
      .select('tema_id, nota')
      .eq('user_id', userId)
      .eq('oposicion_id', oposicionId)
      .eq('modo', 'tema')
      .limit(5000),
  )
  const out = new Map<number, NotaTema>()
  for (const r of rows ?? []) {
    if (r.tema_id == null) continue
    const tema = Number(r.tema_id)
    const nota = Number(r.nota ?? 0)
    const prev = out.get(tema)
    out.set(tema, { mejor: prev ? Math.max(prev.mejor, nota) : nota, intentos: (prev?.intentos ?? 0) + 1 })
  }
  return out
}

/**
 * Última respuesta guardada de cada pregunta (id → letra, o null si se dejó
 * en blanco), mirando los intentos más recientes de la oposición.
 */
export async function fetchUltimasRespuestas(
  userId: string,
  oposicionId: string,
  limite = 500,
): Promise<Map<string, Letra | null>> {
  const rows = unwrap(
    await db()
      .from('test_intentos')
      .select('respuestas, created_at')
      .eq('user_id', userId)
      .eq('oposicion_id', oposicionId)
      .order('created_at', { ascending: false })
      .limit(limite),
  )
  const out = new Map<string, Letra | null>()
  // Del más reciente al más antiguo: la primera vez que aparece es la última respuesta.
  for (const r of rows ?? []) {
    for (const { id, elegida } of parseRespuestas(r.respuestas)) {
      if (!out.has(id)) out.set(id, elegida)
    }
  }
  return out
}
