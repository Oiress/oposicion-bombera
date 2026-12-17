/**
 * Errores de Supabase (PostgREST, Postgres y almacén) traducidos a un aviso
 * en español con el motivo. Los guardados del visor hablan directamente con
 * las tablas, así que los códigos que antes traducía la API llegan ahora tal
 * cual: aquí se convierten en algo que se pueda enseñar.
 */

export type DataErrorKind =
  | 'not_found'
  | 'session'
  | 'forbidden'
  | 'too_large'
  | 'invalid'
  | 'network'
  | 'unavailable'
  | 'unknown'

export class DataError extends Error {
  constructor(
    message: string,
    readonly kind: DataErrorKind,
    /** Código original (Postgres, PostgREST o HTTP), para depurar. */
    readonly code: string | null = null,
  ) {
    super(message)
    this.name = 'DataError'
  }
}

const MESSAGES: Record<DataErrorKind, string> = {
  not_found: 'No se ha encontrado.',
  session: 'Tu sesión ha caducado. Vuelve a iniciar sesión.',
  forbidden: 'No tienes permiso para hacer esto en este tema.',
  too_large: 'Es demasiado grande para guardarlo.',
  invalid: 'Los datos no son válidos.',
  network: 'No se ha podido conectar con el servidor. Comprueba tu conexión.',
  unavailable: 'El servicio no está disponible ahora mismo. Inténtalo en unos minutos.',
  unknown: 'Respuesta inesperada del servidor.',
}

/** Códigos de Postgres y PostgREST → tipo de error. */
const CODE_KINDS: Record<string, DataErrorKind> = {
  // Postgres
  '23514': 'too_large', // check_violation: todas las CHECK del visor son límites de tamaño
  '22001': 'too_large', // string_data_right_truncation
  '54000': 'too_large', // program_limit_exceeded (p. ej. jsonb enorme)
  '42501': 'forbidden', // insufficient_privilege / fila que no cumple RLS
  '23503': 'not_found', // foreign_key_violation: el tema ya no existe
  '23502': 'invalid', // not_null_violation
  '23505': 'invalid', // unique_violation
  '22P02': 'invalid', // invalid_text_representation
  '22023': 'invalid', // invalid_parameter_value
  '57014': 'unavailable', // query_canceled (statement_timeout)
  '53300': 'unavailable', // too_many_connections
  // PostgREST
  PGRST116: 'not_found', // .single() sin filas
  PGRST301: 'session', // JWT no válido
  PGRST302: 'session', // falta el JWT
  PGRST303: 'session', // JWT caducado
  PGRST000: 'unavailable', // no conecta con la base de datos
  PGRST001: 'unavailable',
  PGRST002: 'unavailable',
  PGRST003: 'unavailable', // timeout del pool
  PGRST102: 'invalid', // cuerpo no válido
  PGRST204: 'invalid', // columna desconocida
}

function kindFromStatus(status: number): DataErrorKind {
  if (status === 400) return 'invalid'
  if (status === 401) return 'session'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 413) return 'too_large'
  if (status === 429 || status >= 500) return 'unavailable'
  return 'unknown'
}

function looksLikeNetworkError(message: string): boolean {
  return /failed to fetch|networkerror|load failed|fetch failed|network request failed/i.test(message)
}

/**
 * Convierte cualquier error (de PostgREST, del almacén, de fetch o un
 * DataError) en un DataError con un mensaje en español.
 */
export function toDataError(error: unknown, fallback?: Partial<Record<DataErrorKind, string>>): DataError {
  if (error instanceof DataError) return error
  const make = (kind: DataErrorKind, code: string | null) =>
    new DataError(fallback?.[kind] ?? MESSAGES[kind], kind, code)

  // fetch() lanza TypeError sin red o si se corta la conexión.
  if (error instanceof TypeError) return make('network', null)

  if (error && typeof error === 'object') {
    const e = error as { code?: unknown; status?: unknown; statusCode?: unknown; message?: unknown }
    const message = typeof e.message === 'string' ? e.message : ''
    const code = typeof e.code === 'string' && e.code ? e.code : null
    if (code && CODE_KINDS[code]) return make(CODE_KINDS[code], code)
    if (/row-level security/i.test(message)) return make('forbidden', code ?? '42501')
    if (/jwt expired|invalid jwt/i.test(message)) return make('session', code)
    if (looksLikeNetworkError(message)) return make('network', code)
    // Almacén: StorageApiError trae `status` (y a veces `statusCode` como texto).
    const status =
      typeof e.status === 'number'
        ? e.status
        : typeof e.statusCode === 'string' && /^\d{3}$/.test(e.statusCode)
          ? Number(e.statusCode)
          : null
    if (status) {
      // El almacén responde 400 "Object not found" también cuando RLS no deja leer.
      if (/not.?found/i.test(message)) return make('not_found', String(status))
      return make(kindFromStatus(status), String(status))
    }
    if (code) return make('unknown', code)
  }
  return make('unknown', null)
}

/** Texto para el detalle de un aviso a partir de cualquier error. */
export function errorDetail(error: unknown): string {
  return toDataError(error).message
}

/** ¿El error dice que la fila (o el objeto) ya no existe? */
export function isNotFound(error: unknown): boolean {
  return toDataError(error).kind === 'not_found'
}

/**
 * Para los resultados de supabase-js ({ data, error }): devuelve `data` o
 * lanza el DataError correspondiente.
 */
export function unwrap<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw toDataError(result.error)
  return result.data
}
