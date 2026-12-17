// Códigos de error que /auth/callback/ pasa a /login/?error=<código>. Se usan
// códigos fijos (y no el texto que devuelva Supabase) para que nadie pueda
// inyectar mensajes arbitrarios en la página de login con un enlace.

export const AUTH_ERROR_MESSAGES = {
  enlace_invalido:
    'El enlace no es válido o ha caducado. Si querías cambiar la contraseña, pide otro enlace y ábrelo en este mismo navegador.',
  enlace_incompleto: 'El enlace está incompleto. Ábrelo de nuevo desde el correo que te enviamos.',
  sin_servicio: 'Ahora mismo no podemos comprobar tu enlace. Inténtalo de nuevo en unos minutos.',
  sesion_requerida:
    'Tu enlace para cambiar la contraseña ha caducado o no es válido. Pide uno nuevo y ábrelo antes de 15 minutos.',
} as const

export type AuthErrorCode = keyof typeof AUTH_ERROR_MESSAGES

export function authErrorMessage(code: string | string[] | undefined): string | null {
  const value = Array.isArray(code) ? code[0] : code
  if (!value) return null
  return value in AUTH_ERROR_MESSAGES ? AUTH_ERROR_MESSAGES[value as AuthErrorCode] : null
}
