'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { forgotPasswordSchema, type ForgotPasswordInput } from '@/lib/auth/schemas'
import { authErrorText, SERVICE_UNAVAILABLE } from '@/lib/auth/auth-errors'
import { getSupabase } from '@/lib/supabase/client'
import { absoluteUrl } from '@/lib/site'

/** Adonde lleva el enlace del correo (debe estar en "Redirect URLs" de Supabase). */
const RESET_PASSWORD_PATH = '/restablecer-contrasena/'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function ForgotPasswordForm() {
  const [serverError, setServerError] = useState<string | null>(null)
  const [sentMessage, setSentMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
  })

  function onSubmit(data: ForgotPasswordInput) {
    setServerError(null)
    startTransition(async () => {
      const supabase = getSupabase()
      // Sin URL pública no hay a dónde mandar el enlace: no se envía el correo.
      const redirectTo = absoluteUrl(RESET_PASSWORD_PATH)
      if (!supabase || !redirectTo) {
        setServerError(SERVICE_UNAVAILABLE)
        return
      }
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(data.email, { redirectTo })
        // Mismo mensaje exista o no la cuenta, para no revelar qué correos
        // están registrados. Solo se avisa de lo que el usuario puede arreglar.
        if (error && (error.status === 429 || error.status === undefined || error.status >= 500)) {
          setServerError(authErrorText(error, SERVICE_UNAVAILABLE))
          return
        }
        setSentMessage(
          `Si existe una cuenta con ${data.email}, recibirás un correo con un enlace para crear una contraseña nueva. Ábrelo en este mismo navegador.`,
        )
      } catch (error) {
        setServerError(authErrorText(error, SERVICE_UNAVAILABLE))
      }
    })
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        {sentMessage ? (
          <>
            <CardHeader className="text-center">
              <MailCheck className="mx-auto mb-2 h-10 w-10 text-acento-texto" aria-hidden="true" />
              <CardTitle className="text-2xl">Revisa tu correo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-center text-sm text-muted-foreground">
              <p role="status">{sentMessage}</p>
              <p>Si no lo ves en unos minutos, mira en la carpeta de spam o correo no deseado.</p>
              <p>
                <Link href="/login/" className="font-medium text-acento-texto hover:underline">
                  Volver a iniciar sesión
                </Link>
              </p>
            </CardContent>
          </>
        ) : (
          <>
            <CardHeader className="text-center">
              <CardTitle className="text-2xl">Recuperar contraseña</CardTitle>
              <CardDescription>
                Escribe el correo de tu cuenta y te enviaremos un enlace para crear una contraseña
                nueva.
              </CardDescription>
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
                  {isPending ? 'Enviando...' : 'Enviar enlace'}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                ¿Te has acordado?{' '}
                <Link href="/login/" className="font-medium text-acento-texto hover:underline">
                  Iniciar sesión
                </Link>
              </p>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  )
}
