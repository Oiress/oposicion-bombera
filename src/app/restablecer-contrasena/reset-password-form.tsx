'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { resetPasswordSchema, type ResetPasswordInput } from '@/lib/auth/schemas'
import {
  authErrorText,
  RECOVERY_LINK_INVALID,
  SERVICE_UNAVAILABLE,
} from '@/lib/auth/auth-errors'
import { getSupabase } from '@/lib/supabase/client'
import { checkRecoverySession } from './reset-password'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function ResetPasswordForm({ email }: { email: string | null }) {
  const [serverError, setServerError] = useState<string | null>(null)
  const [linkExpired, setLinkExpired] = useState(false)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
  })

  function onSubmit(data: ResetPasswordInput) {
    setServerError(null)
    setLinkExpired(false)
    startTransition(async () => {
      const supabase = getSupabase()
      if (!supabase) {
        setServerError(SERVICE_UNAVAILABLE)
        return
      }
      try {
        // Se vuelve a comprobar al guardar: los 15 minutos pueden haber pasado.
        const check = await checkRecoverySession()
        if (check.status !== 'ready') {
          setServerError(check.status === 'unavailable' ? SERVICE_UNAVAILABLE : RECOVERY_LINK_INVALID)
          setLinkExpired(check.status === 'invalid')
          return
        }
        const { error } = await supabase.auth.updateUser({ password: data.password })
        if (error) {
          setServerError(
            authErrorText(error, 'No se ha podido cambiar la contraseña. Inténtalo de nuevo.'),
          )
          return
        }
        toast.success('Contraseña cambiada')
        router.replace('/')
      } catch (error) {
        setServerError(authErrorText(error, SERVICE_UNAVAILABLE))
      }
    })
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Nueva contraseña</CardTitle>
          <CardDescription>
            {email ? `Elige una contraseña nueva para ${email}.` : 'Elige una contraseña nueva.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            {/* Ayuda a los gestores de contraseñas a asociarla a la cuenta. */}
            {email && (
              <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
            )}

            <div className="space-y-2">
              <Label htmlFor="password">Nueva contraseña</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                aria-describedby={errors.password ? 'password-error' : undefined}
                aria-invalid={!!errors.password}
                {...register('password')}
              />
              {errors.password && (
                <p id="password-error" className="text-sm text-destructive" role="alert">
                  {errors.password.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirmar contraseña</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                aria-describedby={errors.confirmPassword ? 'confirm-error' : undefined}
                aria-invalid={!!errors.confirmPassword}
                {...register('confirmPassword')}
              />
              {errors.confirmPassword && (
                <p id="confirm-error" className="text-sm text-destructive" role="alert">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>

            {serverError && (
              <div
                className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive"
                role="alert"
              >
                {serverError}
                {linkExpired && (
                  <Link
                    href="/recuperar-contrasena/"
                    className="mt-2 block font-medium underline underline-offset-4"
                  >
                    Pedir un enlace nuevo
                  </Link>
                )}
              </div>
            )}

            <Button
              type="submit"
              className="w-full bg-acento text-acento-foreground hover:bg-acento/90"
              disabled={isPending}
              aria-busy={isPending}
            >
              {isPending ? 'Guardando...' : 'Guardar contraseña'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
