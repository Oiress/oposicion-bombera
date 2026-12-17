/**
 * Errores de las API del visor. Todas devuelven `{ error: "mensaje en español" }`
 * con el código HTTP correspondiente (400/401/403/404/413/429/500/503).
 */

/** Error de una respuesta no satisfactoria, con el mensaje que da la API. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** Mensaje genérico por código, si la API no da uno legible. */
function fallbackMessage(status: number): string {
  if (status === 401) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
  if (status === 403) return 'No tienes acceso a este tema.'
  if (status === 404) return 'No se ha encontrado.'
  if (status === 413) return 'La petición es demasiado grande.'
  if (status === 429) return 'Demasiadas peticiones, inténtalo más tarde.'
  if (status === 503) return 'El servicio no está disponible ahora mismo.'
  return `Error del servidor (${status}).`
}

/** Lee el `error` de una respuesta fallida (sin lanzar nunca). */
export async function readApiError(res: Response): Promise<ApiError> {
  let message = ''
  try {
    const data: unknown = await res.json()
    if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
      message = data.error
    }
  } catch {
    // Cuerpo vacío o que no es JSON: se usa el mensaje genérico.
  }
  return new ApiError(res.status, message.trim() || fallbackMessage(res.status))
}

/** Devuelve el JSON si la respuesta es correcta; si no, lanza un `ApiError`. */
export async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) throw await readApiError(res)
  return (await res.json()) as T
}

/** Texto para el detalle de un aviso a partir de cualquier error. */
export function errorDetail(error: unknown): string {
  if (error instanceof ApiError) return error.message
  // fetch() lanza TypeError cuando no hay red o se corta la conexión.
  if (error instanceof TypeError) {
    return 'No se ha podido conectar con el servidor. Comprueba tu conexión.'
  }
  return 'Respuesta inesperada del servidor.'
}

/** ¿Es un 404 de la API? (p. ej. una anotación que ya no existe) */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}
