import type { Metadata } from 'next'
import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { AUTH_ERROR_MESSAGES } from '@/app/auth/messages'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { ResetPasswordForm } from './reset-password-form'

export const metadata: Metadata = {
  title: 'Nueva contraseña — CEIS Murcia',
  robots: { index: false },
}

// Se llega aquí desde el enlace del correo de recuperación, que pasa por
// /auth/callback y deja abierta una sesión. Sin sesión no hay nada que cambiar.
export default async function RestablecerContrasenaPage() {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl">Enlace caducado</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6 text-center text-sm text-muted-foreground">
            <p>{AUTH_ERROR_MESSAGES.sesion_requerida}</p>
            <Link
              href="/recuperar-contrasena"
              className={cn(
                buttonVariants(),
                'w-full bg-[hsl(15,85%,50%)] [a]:hover:bg-[hsl(15,85%,42%)] text-white'
              )}
            >
              Pedir un enlace nuevo
            </Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  return <ResetPasswordForm email={user.email ?? null} />
}
