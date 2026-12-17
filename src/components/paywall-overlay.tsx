import Link from 'next/link'
import { Button } from './ui/button'
import { Lock } from 'lucide-react'

interface PaywallOverlayProps {
  /** Si el usuario tiene sesión iniciada. */
  isAuthenticated?: boolean
  /** Ruta relativa a la que volver tras iniciar sesión o registrarse (p. ej. el tema actual). */
  nextPath?: string
}

function withNext(href: string, nextPath?: string) {
  return nextPath ? `${href}?next=${encodeURIComponent(nextPath)}` : href
}

export function PaywallOverlay({ isAuthenticated = false, nextPath }: PaywallOverlayProps) {
  return (
    <div className="relative mt-8 rounded-xl border bg-gradient-to-b from-transparent to-background">
      {/* Fade gradient */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-transparent to-background" />

      {/* Overlay content */}
      <div className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(15,85%,50%)]/10">
          <Lock className="h-7 w-7 text-[hsl(15,85%,50%)]" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-bold">Contenido para suscriptores</h2>

        {isAuthenticated ? (
          <>
            <p className="max-w-sm text-sm text-muted-foreground">
              Este tema forma parte del temario premium. Con tu cuenta gratuita puedes estudiar
              los temas gratuitos con subrayados, notas y resumen.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="outline" nativeButton={false} render={<Link href="/temas" />}>
                Ver todos los temas
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="max-w-sm text-sm text-muted-foreground">
              Este tema está disponible en la versión premium. Crea una cuenta gratuita o inicia
              sesión para seguir estudiando.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                nativeButton={false}
                render={<Link href={withNext('/register', nextPath)} />}
                className="bg-[hsl(15,85%,50%)] hover:bg-[hsl(15,85%,42%)] text-white"
              >
                Crear cuenta gratuita
              </Button>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={withNext('/login', nextPath)} />}
              >
                Iniciar sesión
              </Button>
            </div>
          </>
        )}

        <p className="text-xs text-muted-foreground">
          Próximamente disponible la suscripción premium.
        </p>
      </div>
    </div>
  )
}
