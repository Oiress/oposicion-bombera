import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/app/auth/redirect'
import type { AuthErrorCode } from '@/app/auth/messages'

// Destino de los enlaces de los correos de Supabase Auth (confirmación de
// registro, recuperación de contraseña, cambio de correo…).
//
// Admite los dos formatos:
//  - PKCE: ?code=…  → exchangeCodeForSession. Es lo que llega con las
//    plantillas por defecto ({{ .ConfirmationURL }}) porque @supabase/ssr usa
//    flowType 'pkce'. Requiere la cookie code-verifier que se guardó al pedir
//    el correo, así que el enlace debe abrirse en el mismo navegador.
//  - token_hash: ?token_hash=…&type=… → verifyOtp. Es lo que llega si las
//    plantillas de correo apuntan a
//    {{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=<tipo>;
//    funciona en cualquier navegador.
//
// En los dos casos ?next= indica adónde ir después (solo rutas relativas).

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

function redirectToLogin(request: NextRequest, code: AuthErrorCode) {
  const url = new URL('/login', request.url)
  url.searchParams.set('error', code)
  return NextResponse.redirect(url)
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type = searchParams.get('type')
  const next = safeNextPath(searchParams.get('next'))

  if (!code && !(tokenHash && isOtpType(type))) {
    // Sin parámetros válidos, o Supabase devolvió ?error=…&error_description=…
    const supabaseError = searchParams.get('error') ?? searchParams.get('error_code')
    return redirectToLogin(request, supabaseError ? 'enlace_invalido' : 'enlace_incompleto')
  }

  try {
    const supabase = await createSupabaseServerClient()
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash! })

    if (error) {
      return redirectToLogin(request, 'enlace_invalido')
    }
  } catch {
    // Fallo de red o configuración: mejor un mensaje en /login que un 500.
    return redirectToLogin(request, 'enlace_invalido')
  }

  // Las cookies de sesión que escribe createSupabaseServerClient (a través de
  // cookies() de next/headers) se añaden a esta respuesta.
  return NextResponse.redirect(new URL(next, request.url))
}
