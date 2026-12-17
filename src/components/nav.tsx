import Link from 'next/link'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { cn } from '@/lib/utils'
import { ThemeToggle } from './theme-toggle'
import { Button, buttonVariants } from './ui/button'
import { logoutAction } from '@/app/actions/auth'

export async function Nav() {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <Link
          href="/"
          className="flex items-center gap-2 font-bold text-lg tracking-tight"
          aria-label="Inicio CEIS Oposiciones"
        >
          <span className="text-[hsl(15,85%,50%)]">🔥</span>
          <span>CEIS Murcia</span>
        </Link>

        <nav className="flex items-center gap-2" aria-label="Navegación principal">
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
