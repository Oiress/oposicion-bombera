import type { Metadata } from 'next'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'Página no encontrada',
  robots: { index: false },
}

export default function NotFound() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-16">
      <div className="max-w-md text-center">
        <p className="mb-2 font-mono text-sm font-semibold text-acento-texto">Error 404</p>
        <h1 className="mb-4 font-heading text-3xl font-black tracking-tight text-titulo uppercase">Página no encontrada</h1>
        <p className="mb-8 text-muted-foreground">
          La página que buscas no existe o ya no está disponible. Comprueba la dirección o vuelve
          al inicio.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className={cn(
              buttonVariants({ size: 'lg' }),
              'bg-acento text-acento-foreground [a]:hover:bg-acento/90 px-6'
            )}
          >
            Elegir oposición
          </Link>
        </div>
      </div>
    </div>
  )
}
