'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { registerSchema, type RegisterInput } from '@/lib/schemas'
import { authErrorText, SERVICE_UNAVAILABLE } from '@/lib/auth/auth-errors'
import { safeNextPath, withNext } from '@/lib/auth/redirect'
import { getSupabase } from '@/lib/supabase/client'
import { absoluteUrl } from '@/lib/site'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/**
 * Registro desde el navegador. Solo se usa si NEXT_PUBLIC_REGISTRO_ABIERTO es
 * 'true' (ver page.tsx); hoy no se muestra.
 */
export function RegisterForm() {
  const searchParams = useSearchParams()
  const router = useRouter()
  // Ruta a la que volver tras registrarse (solo rutas relativas de esta web).
  const next = safeNextPath(searchParams.get('next'))
  const [serverError, setServerError] = useState<string | null>(null)
  const [sentMessage, setSentMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
  })

  function onSubmit(data: RegisterInput) {
    setServerError(null)
    startTransition(async () => {
      const supabase = getSupabase()
      const emailRedirectTo = absoluteUrl(`/auth/callback/?next=${encodeURIComponent(next)}`)
      if (!supabase || !emailRedirectTo) {
        setServerError(SERVICE_UNAVAILABLE)
        return
      }
      try {
        const { data: result, error } = await supabase.auth.signUp({
          email: data.email,
          password: data.password,
          options: { emailRedirectTo },
        })
        if (error) {
          setServerError(authErrorText(error, 'Error al crear la cuenta. Inténtalo de nuevo.'))
          return
        }
        // Con la confirmación de correo activada, signUp no abre sesión: hay
        // que abrir el enlace del correo (que pasa por /auth/callback/).
        // Supabase responde igual si el correo ya existía, para no revelarlo.
        if (!result.session) {
          setSentMessage(
            `Te hemos enviado un correo a ${data.email}. Abre el enlace que contiene para confirmar tu cuenta y empezar a estudiar.`,
          )
          return
        }
        router.replace(next)
      } catch (error) {
        setServerError(authErrorText(error, SERVICE_UNAVAILABLE))
      }
    })
  }

  if (sentMessage) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <MailCheck className="mx-auto mb-2 h-10 w-10 text-acento-texto" aria-hidden="true" />
            <CardTitle className="text-2xl">Revisa tu correo</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center text-sm text-muted-foreground">
            <p role="status">{sentMessage}</p>
            <p>Si no lo ves en unos minutos, mira en la carpeta de spam o correo no deseado.</p>
            <p>
              ¿Ya lo has confirmado?{' '}
              <Link
                href={withNext('/login/', next)}
                className="font-medium text-acento-texto hover:underline"
              >
                Iniciar sesión
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Crear cuenta</CardTitle>
          <CardDescription>Crea tu cuenta para empezar a estudiar</CardDescription>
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
              <Label htmlFor="password">Contraseña</Label>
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
              </div>
            )}

            <Button
              type="submit"
              className="w-full bg-acento text-acento-foreground hover:bg-acento/90"
              disabled={isPending}
              aria-busy={isPending}
            >
              {isPending ? 'Creando cuenta...' : 'Crear cuenta'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            ¿Ya tienes cuenta?{' '}
            <Link
              href={withNext('/login/', next)}
              className="font-medium text-acento-texto hover:underline"
            >
              Iniciar sesión
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
