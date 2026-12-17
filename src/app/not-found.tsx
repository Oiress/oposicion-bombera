import type { Metadata } from 'next'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'Página no encontrada — CEIS Murcia',
  robots: { index: false },
}

export default function NotFound() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-16">
      <div className="max-w-md text-center">
        <p className="mb-2 font-mono text-sm font-semibold text-[hsl(15,85%,50%)]">Error 404</p>
        <h1 className="mb-4 text-3xl font-bold tracking-tight">Página no encontrada</h1>
        <p className="mb-8 text-muted-foreground">
          La página que buscas no existe o ya no está disponible. Comprueba la dirección o vuelve
          al temario.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/temas"
            className={cn(
              buttonVariants({ size: 'lg' }),
              'bg-[hsl(15,85%,50%)] [a]:hover:bg-[hsl(15,85%,42%)] text-white px-6'
            )}
          >
            Ir al temario
          </Link>
          <Link href="/" className={cn(buttonVariants({ size: 'lg', variant: 'outline' }), 'px-6')}>
            Volver al inicio
          </Link>
        </div>
      </div>
    </div>
  )
}
