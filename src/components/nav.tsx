'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useSession } from '@/lib/auth/session'
import { isOposicionSlug } from '@/lib/oposiciones'
import { seccionActiva } from '@/lib/secciones'
import { signOut } from '@/lib/auth/sign-out'
import { REGISTRO_ABIERTO } from '@/lib/site'
import { Emblema } from './identidad/emblema'
import { BotonMenuSecciones } from './navegacion/boton-menu'
import { ThemeToggle } from './theme-toggle'
import { Button, buttonVariants } from './ui/button'

/** En móvil, botones algo más estrechos para que la barra quepa a 320 px. */
const NAV_ITEM_PADDING = 'px-2 sm:px-2.5'

/** Botones claros sobre la barra marino profundo. */
const NAV_ITEM = cn(
  buttonVariants({ variant: 'ghost', size: 'sm' }),
  NAV_ITEM_PADDING,
  'text-white hover:bg-white/10 hover:text-white dark:hover:bg-white/10 focus-visible:ring-ambar/70',
)

/**
 * Barra superior. La web es estática, así que la sesión se conoce en el
 * navegador: mientras se lee, no se enseñan los botones de cuenta.
 */
export function Nav() {
  const { status } = useSession()
  const router = useRouter()
  const [leaving, setLeaving] = useState(false)

  async function handleSignOut() {
    setLeaving(true)
    try {
      await signOut()
      router.push('/login/')
    } catch {
      toast.error('No se ha podido cerrar la sesión. Inténtalo de nuevo.')
    } finally {
      setLeaving(false)
    }
  }

  return (
    // Altura total 4rem (barra de 3.5rem + cinta de 0.5rem): es la que descuenta
    // el visor (--nav-height).
    <header className="sticky top-0 z-50 w-full bg-marino-profundo text-white">
      <div className="container mx-auto flex h-14 items-center justify-between gap-2 px-3 sm:px-4">
        {/* Menú de secciones (móvil y tableta, solo dentro de una oposición). */}
        <BotonMenuSecciones className={cn(NAV_ITEM, '-ml-1')} />
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 rounded-md whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ambar/70"
          aria-label="Inicio: elegir oposición"
        >
          <Emblema className="h-9 w-8" />
          {/* En móvil solo el emblema: el nombre del enlace lo da aria-label. */}
          <span className="hidden font-heading text-[1.0625rem] leading-none font-black tracking-[0.01em] uppercase min-[26rem]:inline">
            Bombera
            <SeccionActual />
          </span>
        </Link>

        <nav className="ml-auto flex items-center gap-1 sm:gap-2" aria-label="Navegación principal">
          {/* Por debajo de 375 px no cabe todo (dentro de una oposición está
              también el botón de menú): «Oposiciones» lleva al mismo sitio que
              el emblema, así que es lo primero que se oculta y «Salir» sigue a
              la vista. Las secciones (Temario, Tests…) van en la barra lateral. */}
          <Link href="/" className={cn(NAV_ITEM, 'hidden min-[23.4375rem]:inline-flex')}>
            Oposiciones
          </Link>

          {status === 'signed-in' && (
            <>
              <Link
                href="/cuenta/"
                className={NAV_ITEM}
              >
                Mi cuenta
              </Link>
              <Button
                variant="outline"
                size="sm"
                type="button"
                className={cn(
                  NAV_ITEM_PADDING,
                  'border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white focus-visible:ring-ambar/70 dark:border-white/40 dark:bg-transparent',
                )}
                onClick={() => void handleSignOut()}
                disabled={leaving}
              >
                Salir
              </Button>
            </>
          )}
          {status === 'signed-out' && (
            <>
              <Link
                href="/login/"
                className={NAV_ITEM}
              >
                Entrar
              </Link>
              {REGISTRO_ABIERTO && (
                <Link
                  href="/register/"
                  className={cn(
                    buttonVariants({ size: 'sm' }),
                    NAV_ITEM_PADDING,
                    'bg-ambar text-marino-profundo [a]:hover:bg-ambar/90',
                  )}
                >
                  Registrarse
                </Link>
              )}
            </>
          )}

          <ThemeToggle className="text-white hover:bg-white/10 hover:text-white dark:hover:bg-white/10 focus-visible:ring-ambar/70" />
        </nav>
      </div>
      <div className="franja-peligro" aria-hidden="true" />
    </header>
  )
}

/**
 * «· Sección» junto a la marca: la sección de la oposición en la que se está
 * (el visor de un tema cuenta como Temario). Fuera de una oposición, nada.
 */
function SeccionActual() {
  const pathname = usePathname() ?? '/'
  const slug = pathname.split('/')[1]
  const seccion = isOposicionSlug(slug) ? seccionActiva(pathname, slug) : null
  if (!seccion) return null
  return (
    <span className="hidden font-sans text-sm font-normal tracking-normal text-melocoton normal-case md:inline">
      {' '}
      · {seccion.etiqueta}
    </span>
  )
}
