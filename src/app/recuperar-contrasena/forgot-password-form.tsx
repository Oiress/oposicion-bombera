'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { forgotPasswordSchema, type ForgotPasswordInput } from '@/app/auth/schemas'
import { forgotPasswordAction } from '@/app/actions/auth'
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
    const formData = new FormData()
    formData.set('email', data.email)

    startTransition(async () => {
      const result = await forgotPasswordAction(formData)
      if (!result) return
      if ('error' in result) {
        setServerError(result.error)
      } else {
        setSentMessage(result.message)
      }
    })
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        {sentMessage ? (
          <>
            <CardHeader className="text-center">
              <MailCheck className="mx-auto mb-2 h-10 w-10 text-[hsl(15,85%,50%)]" aria-hidden="true" />
              <CardTitle className="text-2xl">Revisa tu correo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-center text-sm text-muted-foreground">
              <p role="status">{sentMessage}</p>
              <p>Si no lo ves en unos minutos, mira en la carpeta de spam o correo no deseado.</p>
              <p>
                <Link href="/login" className="font-medium text-[hsl(15,85%,50%)] hover:underline">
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
                  className="w-full bg-[hsl(15,85%,50%)] hover:bg-[hsl(15,85%,42%)] text-white"
                  disabled={isPending}
                  aria-busy={isPending}
                >
                  {isPending ? 'Enviando...' : 'Enviar enlace'}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                ¿Te has acordado?{' '}
                <Link href="/login" className="font-medium text-[hsl(15,85%,50%)] hover:underline">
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
