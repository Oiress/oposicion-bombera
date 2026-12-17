import { createServerClient } from '@supabase/ssr'
import type { User } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { getSupabasePublicEnv } from '@/lib/supabase/env'

/** Tiempo máximo que esperamos a Supabase para refrescar la sesión. */
const GET_USER_TIMEOUT_MS = 3000

let warnedMissingEnv = false

/** Rutas que exigen sesión iniciada. */
function isProtectedPath(pathname: string) {
  return pathname === '/cuenta' || pathname.startsWith('/cuenta/')
}

/** Redirige a /login?next=<ruta+query> conservando las cookies ya preparadas. */
function redirectToLogin(request: NextRequest, carryCookiesFrom?: NextResponse) {
  const { pathname, search } = request.nextUrl
  const url = request.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  url.searchParams.set('next', `${pathname}${search}`)

  const redirect = NextResponse.redirect(url)
  carryCookiesFrom?.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  return redirect
}

/** getUser() con límite de tiempo; si lanza, falla o tarda, devuelve null. */
async function getUserSafely(
  getUser: () => Promise<{ data: { user: User | null } }>
): Promise<User | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[proxy] Supabase no respondió en ${GET_USER_TIMEOUT_MS} ms; sigo sin refrescar sesión.`)
      resolve(null)
    }, GET_USER_TIMEOUT_MS)
  })

  try {
    return await Promise.race([getUser().then(({ data }) => data.user ?? null), timeout])
  } catch (error) {
    console.error('[proxy] Error al refrescar la sesión de Supabase:', error)
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function proxy(request: NextRequest) {
  const env = getSupabasePublicEnv()

  // Sin variables de Supabase la web sigue funcionando: no hay sesión que
  // refrescar y nadie puede estar autenticado.
  if (!env) {
    if (!warnedMissingEnv) {
      warnedMissingEnv = true
      console.warn(
        '[proxy] Faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY: ' +
          'no se refresca la sesión y las rutas protegidas redirigen a /login.'
      )
    }
    if (isProtectedPath(request.nextUrl.pathname)) {
      return redirectToLogin(request)
    }
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  // Refresca la sesión si ha caducado (lo necesitan los Server Components).
  // Si Supabase falla o tarda, la petición sigue sin usuario.
  const user = await getUserSafely(() => supabase.auth.getUser())

  // /cuenta exige sesión: sin usuario verificado, a /login?next=…
  if (!user && isProtectedPath(request.nextUrl.pathname)) {
    return redirectToLogin(request, supabaseResponse)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
