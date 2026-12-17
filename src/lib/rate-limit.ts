/**
 * Rate limiter EN MEMORIA.
 *
 * IMPORTANTE: el estado vive en la memoria del proceso, así que el límite solo
 * se aplica POR INSTANCIA (cada lambda/contenedor tiene su propio contador) y se
 * reinicia en cada arranque en frío o redeploy. Con varias instancias, un mismo
 * usuario puede llegar a N × el límite. Sirve como freno básico contra abusos y
 * bucles del cliente, no como garantía.
 *
 * PARA PRODUCCIÓN CON VARIAS INSTANCIAS: sustituir la implementación con Map por
 * Upstash Redis (o similar) manteniendo la misma firma exportada:
 *   checkLimit(userId, action, limit?): boolean
 * Las rutas de la API solo importan checkLimit y RATE_LIMITS, así que el cambio
 * queda en este fichero.
 */

export interface RateLimit {
  /** Número máximo de llamadas permitidas dentro de la ventana. */
  max: number
  /** Duración de la ventana en milisegundos. */
  windowMs: number
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/** Límite por defecto: 100 llamadas por usuario y acción cada hora. */
const DEFAULT_LIMIT: RateLimit = { max: 100, windowMs: HOUR }

/**
 * Límites por acción. Son generosos a propósito: el visor guarda solo
 * (progreso cada 5 s, resumen con debounce de 1 s, dibujos con debounce de 2 s),
 * así que deben dejar margen de sobra al uso normal y cortar solo el abuso.
 */
export const RATE_LIMITS = {
  // Subrayar mucho al estudiar es normal: 300 por hora deja margen de sobra.
  'annotation-create': { max: 300, windowMs: HOUR },
  'annotation-update': { max: 120, windowMs: MINUTE },
  'annotation-delete': { max: 120, windowMs: MINUTE },
  'summary-write': { max: 120, windowMs: MINUTE },
  'drawing-write': { max: 60, windowMs: MINUTE },
  'progress-write': { max: 60, windowMs: MINUTE },
} satisfies Record<string, RateLimit>

export type RateLimitAction = keyof typeof RATE_LIMITS

interface BucketEntry {
  count: number
  windowStart: number
  windowMs: number
}

const buckets = new Map<string, BucketEntry>()

/** Por encima de este número de claves se purgan las ventanas caducadas. */
const MAX_BUCKETS_BEFORE_SWEEP = 10_000

function sweepExpired(now: number) {
  for (const [key, entry] of buckets) {
    if (now - entry.windowStart > entry.windowMs) buckets.delete(key)
  }
}

/**
 * Devuelve true si la llamada está permitida y false si se ha superado el límite.
 * Si no se pasa `limit`, se usa el de RATE_LIMITS para la acción (o el límite
 * por defecto: 100 llamadas por hora).
 */
export function checkLimit(userId: string, action: string, limit?: RateLimit): boolean {
  const { max, windowMs } =
    limit ?? (RATE_LIMITS as Record<string, RateLimit>)[action] ?? DEFAULT_LIMIT
  const key = `${userId}:${action}`
  const now = Date.now()

  if (buckets.size > MAX_BUCKETS_BEFORE_SWEEP) sweepExpired(now)

  const entry = buckets.get(key)

  if (!entry || now - entry.windowStart > windowMs) {
    buckets.set(key, { count: 1, windowStart: now, windowMs })
    return true
  }

  if (entry.count >= max) {
    return false
  }

  entry.count++
  return true
}
