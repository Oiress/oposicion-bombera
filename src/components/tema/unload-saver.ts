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
 * Fuera de este módulo no se usa `keepalive`, para que el presupuesto sea
 * solo suyo. `sendBeacon` no sirve: solo hace POST y las API usan PUT.
 */

/** Por debajo de los 64 KiB del navegador, con margen. */
export const KEEPALIVE_BUDGET_BYTES = 60 * 1024

export interface PendingSave {
  url: string
  body: string
}

export interface UnloadSaveSource {
  /** Menor = antes. */
  priority: number
  /** Lo pendiente de guardar, o null si no hay nada. */
  peek: () => PendingSave | null
  /**
   * Se llama si lo pendiente se ha enviado con `keepalive` (llegará aunque se
   * cierre la página): la fuente debe darlo por enviado y cancelar su
   * guardado programado. `result` dice si el servidor lo aceptó (por si la
   * página sigue viva, p. ej. al cambiar de pestaña).
   */
  markSent: (result: Promise<boolean>) => void
}

const sources = new Set<UnloadSaveSource>()
let listening = false

const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null

export function byteLength(text: string): number {
  return encoder ? encoder.encode(text).length : text.length * 3
}

function send(save: PendingSave, keepalive: boolean): Promise<boolean> {
  return fetch(save.url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: save.body,
    keepalive,
  }).then(
    (res) => res.ok,
    // Best-effort: la página se está yendo.
    () => false,
  )
}

/** Envía todo lo pendiente respetando el presupuesto de `keepalive`. */
export function flushPendingSaves(): void {
  const ordered = [...sources].sort((a, b) => a.priority - b.priority)
  let used = 0
  for (const source of ordered) {
    const pending = source.peek()
    if (!pending) continue
    const bytes = byteLength(pending.body)
    if (used + bytes <= KEEPALIVE_BUDGET_BYTES) {
      used += bytes
      source.markSent(send(pending, true))
    } else {
      // No cabe: se intenta igualmente sin keepalive y se deja programado, por
      // si la página vuelve (caché de historial) y hay que reenviarlo.
      void send(pending, false)
    }
  }
}

function onPageHide() {
  flushPendingSaves()
}

function onVisibilityChange() {
  // En móvil, ocultar la página suele ser lo último que se ve antes de que
  // el sistema la cierre; pagehide no siempre llega.
  if (document.visibilityState === 'hidden') flushPendingSaves()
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
