import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { isSupabaseConfigured } from '@/lib/supabase/env'
import { withTimeout } from '@/lib/supabase/timeout'
import { cn } from '@/lib/utils'
import { ThemeToggle } from './theme-toggle'
import { Button, buttonVariants } from './ui/button'
import { logoutAction } from '@/app/actions/auth'

/**
 * Usuario de la sesión, o null. La barra está en el layout raíz: si Supabase no
 * está configurado, falla o tarda, se pinta como invitado en vez de tumbar la
 * página entera.
 */
async function getNavUser(): Promise<User | null> {
  if (!isSupabaseConfigured()) return null
  try {
    const supabase = await createSupabaseServerClient()
    const { data } = await withTimeout(supabase.auth.getUser(), '[nav] getUser')
    return data.user ?? null
  } catch (error) {
    // Deja pasar los errores internos de Next (p. ej. el de cookies() al prerenderizar).
    unstable_rethrow(error)
    console.error('[nav] No se pudo obtener el usuario de Supabase:', error)
    return null
  }
}

export async function Nav() {
  const user = await getNavUser()

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-16 items-center justify-between gap-2 px-4">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 whitespace-nowrap font-bold text-lg tracking-tight"
          aria-label="Inicio CEIS Oposiciones"
        >
          <span className="text-[hsl(15,85%,50%)]">🔥</span>
          {/* En móvil solo «CEIS» para que la barra quepa a 375 px */}
          <span>
            CEIS<span className="hidden sm:inline"> Murcia</span>
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Navegación principal">
          <Link href="/temas" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Temario
          </Link>

          {user ? (
            <>
              <Link href="/cuenta" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                Mi cuenta
              </Link>
              <form action={logoutAction}>
                <Button variant="outline" size="sm" type="submit">
                  Salir
                </Button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                Entrar
              </Link>
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ size: 'sm' }),
                  'bg-[hsl(15,85%,50%)] [a]:hover:bg-[hsl(15,85%,42%)] text-white'
                )}
              >
                Registrarse
              </Link>
            </>
          )}

          <ThemeToggle />
        </nav>
      </div>
    </header>
  )
}
