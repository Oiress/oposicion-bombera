import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { isSupabaseConfigured } from '@/lib/supabase/env'
import { AUTH_ERROR_MESSAGES } from '@/app/auth/messages'
import { getRecentRecoverySession, type RecoverySessionResult } from '@/app/auth/recovery'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { ResetPasswordForm } from './reset-password-form'

export const metadata: Metadata = {
  title: 'Nueva contraseña — CEIS Murcia',
  robots: { index: false },
}

async function checkRecovery(): Promise<RecoverySessionResult> {
  if (!isSupabaseConfigured()) return { ok: false, reason: 'unavailable' }
  const supabase = await createSupabaseServerClient()
  return getRecentRecoverySession(supabase)
}

// Se llega aquí desde el enlace del correo de recuperación, que pasa por
// /auth/callback y deja abierta una sesión marcada como 'recovery'. Solo con
// esa sesión, y durante 15 minutos, se puede elegir contraseña nueva; la
// Server Action (resetPasswordAction) lo vuelve a comprobar al guardar.
export default async function RestablecerContrasenaPage() {
  const recovery = await checkRecovery()

  if (!recovery.ok) {
    const unavailable = recovery.reason === 'unavailable'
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
              {unavailable
                ? 'Ahora mismo no podemos comprobar tu enlace. Inténtalo de nuevo en unos minutos.'
                : AUTH_ERROR_MESSAGES.sesion_requerida}
            </p>
            {!unavailable && (
              <Link
                href="/recuperar-contrasena"
                className={cn(
                  buttonVariants(),
                  'w-full bg-[hsl(15,85%,50%)] [a]:hover:bg-[hsl(15,85%,42%)] text-white'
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

  return <ResetPasswordForm email={recovery.email} />
}
