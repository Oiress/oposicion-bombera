/**
 * Guardado de lo pendiente cuando la página se oculta o se cierra.
 *
 * Al cerrar la pestaña solo sobreviven las peticiones con `keepalive`, y el
 * navegador admite como mucho 64 KiB de cuerpos `keepalive` en vuelo por
 * documento: si se pasa, el fetch falla. Por eso no cada componente manda lo
 * suyo por su cuenta, sino que se registran aquí y un único manejador:
 * 1. pide a cada uno lo que tenga pendiente de verdad (nada si no hay cambios),
 * 2. lo ordena por prioridad (lo pequeño y valioso primero: progreso, resumen,
 *    dibujo),
 * 3. lo envía con `keepalive` mientras la suma de cuerpos quepa en el
 *    presupuesto, y lo que no quepa se envía como petición normal (puede
 *    completarse si la página solo se oculta o entra en la caché de
 *    historial, pero no está garantizado al cerrar).
 *
 * Los envíos son upserts directos a las tablas (RLS). Los de `keepalive` van
 * por el cliente de supabase-js con `fetch` propio (getKeepaliveSupabase);
 * fuera de este módulo no se usa ese cliente, para que el presupuesto sea solo
 * suyo.
 */

import { getKeepaliveSupabase, getSupabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database'

/** Por debajo de los 64 KiB del navegador, con margen. */
export const KEEPALIVE_BUDGET_BYTES = 60 * 1024

type Tables = Database['public']['Tables']

/** Tablas que se guardan con upsert por (user_id, tema_id). */
export type UpsertTable = 'progress' | 'summaries' | 'drawings'

export type PendingSave = {
  [T in UpsertTable]: { table: T; row: Tables[T]['Insert'] }
}[UpsertTable]

export interface UnloadSaveSource {
  /** Menor = antes. */
  priority: number
  /** Lo pendiente de guardar, o null si no hay nada. */
  peek: () => PendingSave | null
  /**
   * Se llama si lo pendiente se ha enviado con `keepalive` (llegará aunque se
   * cierre la página): la fuente debe darlo por enviado y cancelar su
   * guardado programado. `result` dice si se aceptó (por si la página sigue
   * viva, p. ej. al cambiar de pestaña).
   */
  markSent: (result: Promise<boolean>) => void
}

const sources = new Set<UnloadSaveSource>()
let listening = false

const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null

export function byteLength(text: string): number {
  return encoder ? encoder.encode(text).length : text.length * 3
}

/** Bytes del cuerpo que enviará supabase-js (JSON.stringify de la fila). */
export function pendingBytes(save: PendingSave): number {
  return byteLength(JSON.stringify(save.row))
}

/**
 * Upsert de la fila. Se escribe con cada tabla por separado para que los
 * tipos de supabase-js casen con su fila.
 */
function upsert(save: PendingSave, keepalive: boolean): PromiseLike<{ error: unknown }> | null {
  const supabase = keepalive ? getKeepaliveSupabase() : getSupabase()
  if (!supabase) return null
  switch (save.table) {
    case 'progress':
      return supabase.from('progress').upsert(save.row)
    case 'summaries':
      return supabase.from('summaries').upsert(save.row)
    case 'drawings':
      return supabase.from('drawings').upsert(save.row)
  }
}

function send(save: PendingSave, keepalive: boolean): Promise<boolean> {
  const request = upsert(save, keepalive)
  if (!request) return Promise.resolve(false)
  return Promise.resolve(request).then(
    ({ error }) => !error,
    // Best-effort: la página se está yendo.
    () => false,
  )
}

/**
 * Envía todo lo pendiente respetando el presupuesto de `keepalive`. Devuelve
 * una promesa que se cumple cuando han terminado los envíos (para quien quiera
 * esperar, p. ej. antes de cerrar sesión).
 */
export function flushPendingSaves(): Promise<void> {
  const ordered = [...sources].sort((a, b) => a.priority - b.priority)
  const inFlight: Promise<boolean>[] = []
  let used = 0
  for (const source of ordered) {
    const pending = source.peek()
    if (!pending) continue
    const bytes = pendingBytes(pending)
    if (used + bytes <= KEEPALIVE_BUDGET_BYTES) {
      used += bytes
      const result = send(pending, true)
      inFlight.push(result)
      source.markSent(result)
    } else {
      // No cabe: se intenta igualmente sin keepalive y se deja programado, por
      // si la página vuelve (caché de historial) y hay que reenviarlo.
      inFlight.push(send(pending, false))
    }
  }
  return Promise.all(inFlight).then(() => undefined)
}

function onPageHide() {
  void flushPendingSaves()
}

function onVisibilityChange() {
  // En móvil, ocultar la página suele ser lo último que se ve antes de que
  // el sistema la cierre; pagehide no siempre llega.
  if (document.visibilityState === 'hidden') void flushPendingSaves()
}

/** Registra una fuente; devuelve la función para darla de baja. */
export function registerUnloadSave(source: UnloadSaveSource): () => void {
  sources.add(source)
  if (!listening && typeof window !== 'undefined') {
    listening = true
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibilityChange)
  }
  return () => {
    sources.delete(source)
    if (sources.size === 0 && listening) {
      listening = false
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }
}

export const UNLOAD_PRIORITY = {
  progress: 0,
  summary: 1,
  drawing: 2,
} as const
