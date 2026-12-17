/**
 * Lecturas y escrituras del visor, directas a las tablas de Supabase desde el
 * navegador. RLS solo deja ver y tocar las filas propias y solo en temas que
 * el usuario puede leer (`puede_leer_tema`); las restricciones CHECK de la
 * base de datos ponen los límites de tamaño. Antes de escribir se comprueban
 * aquí los mismos límites (VIEWER_LIMITS) para avisar sin ir a la red.
 *
 * Todas las funciones lanzan DataError (src/lib/supabase/errors.ts) con el
 * motivo en español.
 */

import { requireUserId } from '@/lib/auth/session'
import { VIEWER_LIMITS } from '@/lib/schemas'
import { getSupabase, type BrowserSupabase } from '@/lib/supabase/client'
import { DataError, unwrap } from '@/lib/supabase/errors'
import type { Annotation, HighlightColor, Stroke } from '@/types/database'
import type { PendingSave } from './unload-saver'

function db(): BrowserSupabase {
  const supabase = getSupabase()
  if (!supabase) {
    throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
  }
  return supabase
}

// ── Anotaciones ───────────────────────────────────────────────────────────────

const ANNOTATION_COLUMNS =
  'id, user_id, tema_id, paragraph_id, type, content, color, range_start, range_end, created_at, updated_at'

export async function fetchAnnotations(temaId: number): Promise<Annotation[]> {
  const userId = requireUserId()
  const rows = unwrap(
    await db()
      .from('annotations')
      .select(ANNOTATION_COLUMNS)
      .eq('user_id', userId)
      .eq('tema_id', temaId)
      .order('created_at', { ascending: true }),
  )
  return (rows ?? []) as Annotation[]
}

function checkParagraphId(pid: string) {
  if (!pid || pid.length > VIEWER_LIMITS.maxParagraphIdChars) {
    throw new DataError('Este párrafo no se puede anotar.', 'invalid')
  }
}

function checkNote(content: string) {
  if (!content.trim()) throw new DataError('La nota no puede estar vacía.', 'invalid')
  if (content.length > VIEWER_LIMITS.noteMaxChars) {
    throw new DataError(
      `La nota es demasiado larga (máximo ${VIEWER_LIMITS.noteMaxChars.toLocaleString('es-ES')} caracteres).`,
      'too_large',
    )
  }
}

export type NewAnnotation =
  | { type: 'note'; paragraph_id: string; content: string }
  | {
      type: 'highlight'
      paragraph_id: string
      color: HighlightColor
      range_start: number
      range_end: number
    }

export async function createAnnotation(temaId: number, input: NewAnnotation): Promise<Annotation> {
  const userId = requireUserId()
  checkParagraphId(input.paragraph_id)
  if (input.type === 'note') {
    checkNote(input.content)
  } else if (
    !Number.isInteger(input.range_start) ||
    !Number.isInteger(input.range_end) ||
    input.range_start < 0 ||
    input.range_end <= input.range_start ||
    input.range_end > VIEWER_LIMITS.maxRangeOffset
  ) {
    throw new DataError('La selección no es válida.', 'invalid')
  }
  const row = unwrap(
    await db()
      .from('annotations')
      .insert({
        user_id: userId,
        tema_id: temaId,
        paragraph_id: input.paragraph_id,
        type: input.type,
        content: input.type === 'note' ? input.content : null,
        color: input.type === 'highlight' ? input.color : null,
        range_start: input.type === 'highlight' ? input.range_start : null,
        range_end: input.type === 'highlight' ? input.range_end : null,
      })
      .select(ANNOTATION_COLUMNS)
      .single(),
  )
  return row as Annotation
}

/** Cambia el texto de una nota o el color de un subrayado. Si ya no existe, DataError 'not_found'. */
export async function updateAnnotation(
  id: string,
  patch: { content?: string; color?: HighlightColor },
): Promise<Annotation> {
  const userId = requireUserId()
  if (patch.content !== undefined) checkNote(patch.content)
  const row = unwrap(
    await db()
      .from('annotations')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select(ANNOTATION_COLUMNS)
      .single(),
  )
  return row as Annotation
}

/** Borra una anotación propia. Si ya no existía, no es un error. */
export async function deleteAnnotation(id: string): Promise<void> {
  const userId = requireUserId()
  unwrap(await db().from('annotations').delete().eq('id', id).eq('user_id', userId))
}

// ── Resumen ───────────────────────────────────────────────────────────────────

export async function fetchSummary(temaId: number): Promise<string> {
  const userId = requireUserId()
  const row = unwrap(
    await db()
      .from('summaries')
      .select('content')
      .eq('user_id', userId)
      .eq('tema_id', temaId)
      .maybeSingle(),
  )
  return row?.content ?? ''
}

export function summarySave(temaId: number, content: string): PendingSave {
  return { table: 'summaries', row: { user_id: requireUserId(), tema_id: temaId, content } }
}

export async function saveSummary(temaId: number, content: string): Promise<void> {
  if (content.length > VIEWER_LIMITS.summaryMaxChars) {
    throw new DataError('El resumen es demasiado largo.', 'too_large')
  }
  const userId = requireUserId()
  unwrap(await db().from('summaries').upsert({ user_id: userId, tema_id: temaId, content }))
}

// ── Dibujo ────────────────────────────────────────────────────────────────────

export async function fetchStrokes(temaId: number): Promise<Stroke[]> {
  const userId = requireUserId()
  const row = unwrap(
    await db()
      .from('drawings')
      .select('strokes')
      .eq('user_id', userId)
      .eq('tema_id', temaId)
      .maybeSingle(),
  )
  return Array.isArray(row?.strokes) ? row.strokes : []
}

export function drawingSave(temaId: number, strokes: Stroke[]): PendingSave {
  return { table: 'drawings', row: { user_id: requireUserId(), tema_id: temaId, strokes } }
}

export async function saveStrokes(temaId: number, strokes: Stroke[]): Promise<void> {
  const userId = requireUserId()
  unwrap(await db().from('drawings').upsert({ user_id: userId, tema_id: temaId, strokes }))
}

// ── Progreso y "aprendido" ────────────────────────────────────────────────────

export interface ProgressRow {
  scroll_percent: number
  last_paragraph_id: string | null
  aprendido: boolean
}

/** Progreso guardado del tema, o null si aún no hay. */
export async function fetchProgress(temaId: number): Promise<ProgressRow | null> {
  const userId = requireUserId()
  const row = unwrap(
    await db()
      .from('progress')
      .select('scroll_percent, last_paragraph_id, aprendido')
      .eq('user_id', userId)
      .eq('tema_id', temaId)
      .maybeSingle(),
  )
  if (!row) return null
  return {
    scroll_percent: Number(row.scroll_percent ?? 0),
    last_paragraph_id: row.last_paragraph_id ?? null,
    aprendido: row.aprendido === true,
  }
}

/**
 * Fila de progreso de lectura. No lleva `aprendido`: el upsert solo actualiza
 * las columnas que envía, así que no lo pisa.
 */
export function progressSave(
  temaId: number,
  scrollPercent: number,
  lastParagraphId: string | null,
): PendingSave {
  return {
    table: 'progress',
    row: {
      user_id: requireUserId(),
      tema_id: temaId,
      scroll_percent: scrollPercent,
      last_paragraph_id:
        lastParagraphId && lastParagraphId.length <= VIEWER_LIMITS.maxParagraphIdChars
          ? lastParagraphId
          : null,
      last_visited_at: new Date().toISOString(),
    },
  }
}

/** Marca o desmarca el tema como aprendido (la llama). Devuelve el valor guardado. */
export async function saveAprendido(temaId: number, aprendido: boolean): Promise<boolean> {
  const userId = requireUserId()
  const row = unwrap(
    await db()
      .from('progress')
      .upsert({
        user_id: userId,
        tema_id: temaId,
        aprendido,
        aprendido_at: aprendido ? new Date().toISOString() : null,
      })
      .select('aprendido')
      .single(),
  )
  return row?.aprendido === true
}
