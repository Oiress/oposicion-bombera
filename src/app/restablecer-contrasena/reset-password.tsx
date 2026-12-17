'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { completeEmailLink, hasEmailLinkParams } from '@/lib/auth/email-link'
import { AUTH_ERROR_MESSAGES } from '@/lib/auth/messages'
import { decodeJwtClaims, isRecentRecovery } from '@/lib/auth/recovery'
import { getSupabase } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { ResetPasswordForm } from './reset-password-form'

export type RecoveryCheck =
  | { status: 'checking' }
  | { status: 'ready'; email: string | null }
  | { status: 'invalid' }
  | { status: 'unavailable' }

/**
 * Comprueba que hay una sesión abierta por el enlace de recuperación hace
 * menos de 15 minutos (amr 'recovery' en el JWT). Una sesión normal no basta
 * para ofrecer el cambio sin la contraseña actual.
 */
export async function checkRecoverySession(): Promise<RecoveryCheck> {
  const supabase = getSupabase()
  if (!supabase) return { status: 'unavailable' }
  const { data, error } = await supabase.auth.getSession()
  if (error) return { status: 'unavailable' }
  const session = data.session
  if (!session) return { status: 'invalid' }
  const claims = decodeJwtClaims(session.access_token)
  if (!claims || !isRecentRecovery(claims)) return { status: 'invalid' }
  return { status: 'ready', email: session.user.email ?? null }
}

export function ResetPassword() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [check, setCheck] = useState<RecoveryCheck>({ status: 'checking' })

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams(searchParams.toString())
    const run = async (): Promise<RecoveryCheck> => {
      if (hasEmailLinkParams(params)) {
        const result = await completeEmailLink(params)
        // El código ya no sirve: fuera de la URL (y del historial).
        router.replace('/restablecer-contrasena/')
        if (!result.ok) return { status: result.code === 'sin_servicio' ? 'unavailable' : 'invalid' }
      }
      return checkRecoverySession()
    }
    run().then(
      (next) => {
        if (!cancelled) setCheck(next)
      },
      () => {
        if (!cancelled) setCheck({ status: 'unavailable' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [searchParams, router])

  if (check.status === 'checking') {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <p className="text-muted-foreground" role="status">
          Comprobando tu enlace…
        </p>
      </div>
    )
  }

  if (check.status !== 'ready') {
    const unavailable = check.status === 'unavailable'
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl">
              {unavailable ? 'Servicio no disponible' : 'Enlace caducado o no válido'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6 text-center text-sm text-muted-foreground">
            <p role="status">
              {unavailable ? AUTH_ERROR_MESSAGES.sin_servicio : AUTH_ERROR_MESSAGES.sesion_requerida}
            </p>
            {!unavailable && (
              <Link
                href="/recuperar-contrasena/"
                className={cn(
                  buttonVariants(),
                  'w-full bg-acento text-acento-foreground [a]:hover:bg-acento/90',
                )}
              >
                Pedir un enlace nuevo
              </Link>
            )}
          </CardContent>
        </Card>
      </div>
    )
  }

  return <ResetPasswordForm email={check.email} />
}
