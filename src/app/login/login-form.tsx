'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { loginSchema, type LoginInput } from '@/lib/schemas'
import { authErrorText, SERVICE_UNAVAILABLE } from '@/lib/auth/auth-errors'
import { authErrorMessage } from '@/lib/auth/messages'
import { safeNextPath, withNext } from '@/lib/auth/redirect'
import { getSupabase } from '@/lib/supabase/client'
import { REGISTRO_ABIERTO } from '@/lib/site'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Inicio de sesión con correo y contraseña, todo en el navegador. */
export function LoginForm() {
  const searchParams = useSearchParams()
  const router = useRouter()
  // Ruta a la que volver tras entrar (solo rutas relativas de esta web).
  const next = safeNextPath(searchParams.get('next'))
  // Mensaje inicial, p. ej. un enlace de correo caducado (solo códigos conocidos).
  const [serverError, setServerError] = useState<string | null>(() =>
    authErrorMessage(searchParams.get('error') ?? undefined),
  )
  const [isPending, startTransition] = useTransition()

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  })

  function onSubmit(data: LoginInput) {
    setServerError(null)
    startTransition(async () => {
      const supabase = getSupabase()
      if (!supabase) {
        setServerError(SERVICE_UNAVAILABLE)
        return
      }
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: data.email,
          password: data.password,
        })
        if (error) {
          setServerError(authErrorText(error, 'Correo o contraseña incorrectos. Inténtalo de nuevo.'))
          return
        }
        router.replace(next)
      } catch (error) {
        setServerError(authErrorText(error, SERVICE_UNAVAILABLE))
      }
    })
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Iniciar sesión</CardTitle>
          <CardDescription>Accede a tu cuenta para continuar estudiando</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Correo electrónico</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                aria-describedby={errors.email ? 'email-error' : undefined}
                aria-invalid={!!errors.email}
                {...register('email')}
              />
              {errors.email && (
                <p id="email-error" className="text-sm text-destructive" role="alert">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="password">Contraseña</Label>
                <Link
                  href="/recuperar-contrasena/"
                  className="text-sm text-muted-foreground hover:text-foreground hover:underline"
                >
                  ¿Has olvidado tu contraseña?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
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

            {serverError && (
              <div
                className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive"
                role="alert"
              >
                {serverError}
              </div>
            )}

            <Button
              type="submit"
              className="w-full bg-acento text-acento-foreground hover:bg-acento/90"
              disabled={isPending}
              aria-busy={isPending}
            >
              {isPending ? 'Entrando...' : 'Iniciar sesión'}
            </Button>
          </form>

          {/* Hoy el registro está cerrado: no hay enlace (ver NEXT_PUBLIC_REGISTRO_ABIERTO). */}
          {REGISTRO_ABIERTO && (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              ¿No tienes cuenta?{' '}
              <Link
                href={withNext('/register/', next)}
                className="font-medium text-acento-texto hover:underline"
              >
                Regístrate
              </Link>
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
