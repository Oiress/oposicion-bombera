'use client'

import { isAuthRetryableFetchError, type EmailOtpType } from '@supabase/supabase-js'
import { getSupabase } from '@/lib/supabase/client'
import type { AuthErrorCode } from './messages'

// Canje de los enlaces de los correos de Supabase Auth en el navegador
// (recuperación de contraseña y, si algún día se abre el registro,
// confirmación de cuenta). Admite los dos formatos:
//  - PKCE: ?code=… → exchangeCodeForSession. Es lo que llega con las
//    plantillas por defecto ({{ .ConfirmationURL }}). Necesita el
//    code_verifier que se guardó al pedir el correo, así que el enlace debe
//    abrirse en el mismo navegador.
//  - token_hash: ?token_hash=…&type=… → verifyOtp. Llega si las plantillas
//    apuntan a {{ .SiteURL }}/…?token_hash={{ .TokenHash }}&type=<tipo>;
//    funciona en cualquier navegador.

const OTP_TYPES: readonly EmailOtpType[] = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]

function isOtpType(value: string | null): value is EmailOtpType {
  return value !== null && (OTP_TYPES as readonly string[]).includes(value)
}

export type EmailLinkResult = { ok: true } | { ok: false; code: AuthErrorCode }

/** ¿La URL trae algo que canjear (o un error de Supabase)? */
export function hasEmailLinkParams(params: URLSearchParams): boolean {
  return params.has('code') || params.has('token_hash') || params.has('error') || params.has('error_code')
}

/**
 * Un mismo código solo se puede canjear una vez: si el componente se monta dos
 * veces (modo estricto de React en desarrollo), la segunda llamada reutiliza
 * la primera en vez de fallar.
 */
const inFlight = new Map<string, Promise<EmailLinkResult>>()

async function exchange(params: URLSearchParams): Promise<EmailLinkResult> {
  const supabase = getSupabase()
  if (!supabase) return { ok: false, code: 'sin_servicio' }

  const code = params.get('code')
  const tokenHash = params.get('token_hash')
  const type = params.get('type')

  if (!code && !(tokenHash && isOtpType(type))) {
    // Sin parámetros válidos, o Supabase devolvió ?error=…&error_description=…
    const supabaseError = params.get('error') ?? params.get('error_code')
    return { ok: false, code: supabaseError ? 'enlace_invalido' : 'enlace_incompleto' }
  }

  try {
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash! })
    if (!error) return { ok: true }
    return { ok: false, code: isAuthRetryableFetchError(error) ? 'sin_servicio' : 'enlace_invalido' }
  } catch {
    return { ok: false, code: 'sin_servicio' }
  }
}

/** Canjea el enlace del correo que viene en `params` y abre la sesión. */
export function completeEmailLink(params: URLSearchParams): Promise<EmailLinkResult> {
  const key = params.get('code') ?? params.get('token_hash') ?? params.toString()
  let promise = inFlight.get(key)
  if (!promise) {
    promise = exchange(params)
    inFlight.set(key, promise)
  }
  return promise
}
