'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useSession } from '@/lib/auth/session'
import { signOut } from '@/lib/auth/sign-out'

/** /cuenta/: protegida en el navegador (sin sesión, a /login/). */
export function CuentaView() {
  const { status, user, role } = useSession()
  const router = useRouter()
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (status === 'signed-out') router.replace('/login/?next=%2Fcuenta%2F')
  }, [status, router])

  if (status === 'unconfigured') return <AvisoSinConexion />
  if (status !== 'signed-in' || !user) {
    return (
      <div className="container mx-auto max-w-lg px-4 py-16" aria-busy="true">
        <span className="sr-only" role="status">
          Cargando tu cuenta…
        </span>
        <div className="h-64 animate-pulse rounded-xl bg-muted" aria-hidden="true" />
      </div>
    )
  }

  const createdAt = user.created_at
    ? new Date(user.created_at).toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '—'

  async function handleSignOut() {
    setLeaving(true)
    try {
      await signOut()
      router.replace('/login/')
    } catch {
      toast.error('No se ha podido cerrar la sesión. Inténtalo de nuevo.')
      setLeaving(false)
    }
  }

  return (
    <div className="container mx-auto max-w-lg px-4 py-16">
      <h1 className="mb-8 text-3xl font-bold">Mi cuenta</h1>

      <Card>
        <CardHeader>
          <CardTitle>Datos de tu cuenta</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-widest">
              Correo electrónico
            </p>
            <p className="font-medium">{user.email}</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-widest">Acceso</p>
            {role === null ? (
              <p className="text-sm text-muted-foreground">Comprobando…</p>
            ) : (
              <Badge
                className={
                  role === 'premium'
                    ? 'bg-acento text-acento-foreground border-0'
                    : 'bg-secondary text-secondary-foreground border-0'
                }
              >
                {role === 'premium'
                  ? 'Temario completo'
                  : role === 'free'
                    ? 'Temas gratuitos'
                    : 'No se ha podido comprobar'}
              </Badge>
            )}
          </div>

          <div className="space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-widest">
              Cuenta creada
            </p>
            <p className="font-medium">{createdAt}</p>
          </div>

          <div className="pt-4 border-t">
            <Button
              variant="outline"
              type="button"
              className="w-full"
              onClick={() => void handleSignOut()}
              disabled={leaving}
            >
              Cerrar sesión
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
