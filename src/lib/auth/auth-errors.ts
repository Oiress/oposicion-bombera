import { isAuthRetryableFetchError } from '@supabase/supabase-js'

/** Sin Supabase configurado, sin red o sin URL pública para los correos. */
export const SERVICE_UNAVAILABLE =
  'El servicio no está disponible ahora mismo. Inténtalo de nuevo más tarde.'

export const RECOVERY_LINK_INVALID =
  'Tu enlace para cambiar la contraseña ha caducado o no es válido. Pide uno nuevo desde "¿Has olvidado tu contraseña?".'

type AuthLikeError = { code?: string; status?: number; message?: string }

/**
 * Mensaje en español para un error de Supabase Auth. `fallback` es el
 * genérico de cada formulario; los casos conocidos tienen el suyo.
 */
export function authErrorText(error: unknown, fallback: string): string {
  if (isAuthRetryableFetchError(error) || error instanceof TypeError) return SERVICE_UNAVAILABLE
  const e = (error ?? {}) as AuthLikeError
  switch (e.code) {
    case 'invalid_credentials':
      return 'Correo o contraseña incorrectos. Inténtalo de nuevo.'
    case 'email_not_confirmed':
      return 'Aún no has confirmado tu correo. Revisa tu bandeja de entrada y abre el enlace que te enviamos.'
    case 'user_already_exists':
    case 'email_exists':
      return 'Este correo ya está registrado. Prueba a iniciar sesión.'
    case 'weak_password':
      return 'La contraseña es demasiado débil. Prueba con otra más larga.'
    case 'same_password':
      return 'La nueva contraseña debe ser distinta de la anterior.'
    case 'signup_disabled':
      return 'El registro de cuentas nuevas está cerrado.'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Demasiados intentos. Espera unos minutos y vuelve a probar.'
  }
  if (e.status === 429) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.'
  if (typeof e.status === 'number' && e.status >= 500) return SERVICE_UNAVAILABLE
  return fallback
}
