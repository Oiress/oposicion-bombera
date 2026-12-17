import { createServerClient } from '@supabase/ssr'
import { isAuthRetryableFetchError, type AuthError, type User } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { getSupabasePublicEnv } from '@/lib/supabase/env'

/**
 * Tiempo máximo que esperamos a Supabase para refrescar la sesión. Es más
 * largo que el de la barra de navegación (que no escribe cookies) porque aquí
 * cortar antes de tiempo es peligroso: si Supabase ya ha rotado el refresh
 * token pero contesta tarde, los tokens nuevos no llegarían al navegador y,
 * pasado el intervalo de reutilización, el siguiente refresco cerraría la
 * sesión. Por eso las peticiones se cancelan de verdad (AbortSignal) en vez
 * de dejar de esperarlas.
 */
const SUPABASE_FETCH_TIMEOUT_MS = 8000

/** Red de seguridad por si algo no respeta la cancelación. */
const GET_USER_TIMEOUT_MS = SUPABASE_FETCH_TIMEOUT_MS + 1000

let warnedMissingEnv = false

/** Rutas que exigen sesión iniciada. */
function isProtectedPath(pathname: string) {
  return pathname === '/cuenta' || pathname.startsWith('/cuenta/')
}

/** Cabeceras anti-caché que @supabase/ssr pide poner junto a las cookies de sesión. */
type SessionHeaders = Record<string, string>

/**
 * fetch para el cliente de Supabase del proxy: cada petición se cancela si no
 * termina antes de que venza `deadline` (respetando la señal que traiga).
 */
function fetchWithDeadline(deadline: AbortSignal): typeof fetch {
  return (input, init) => {
    const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline
    return fetch(input, { ...init, signal })
  }
}

/** Redirige a /login?next=<ruta+query> conservando las cookies y cabeceras ya preparadas. */
function redirectToLogin(
  request: NextRequest,
  carryFrom?: { response: NextResponse; headers: SessionHeaders }
) {
  const { pathname, search } = request.nextUrl
  const url = request.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  url.searchParams.set('next', `${pathname}${search}`)

  const redirect = NextResponse.redirect(url)
  if (carryFrom) {
    carryFrom.response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
    Object.entries(carryFrom.headers).forEach(([key, value]) => redirect.headers.set(key, value))
  }
  return redirect
}

/** getUser() con límite de tiempo; si lanza, falla o tarda, devuelve null. */
async function getUserSafely(
  getUser: () => Promise<{ data: { user: User | null }; error: AuthError | null }>
): Promise<User | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[proxy] Supabase no respondió en ${GET_USER_TIMEOUT_MS} ms; sigo sin refrescar sesión.`)
      resolve(null)
    }, GET_USER_TIMEOUT_MS)
  })

  try {
    const user = getUser().then(({ data, error }) => {
      // Red caída o petición cancelada por SUPABASE_FETCH_TIMEOUT_MS.
      if (isAuthRetryableFetchError(error)) {
        console.warn('[proxy] Supabase no respondió a tiempo o no está accesible; sigo sin refrescar sesión:', error.message)
      }
      return data.user ?? null
    })
    return await Promise.race([user, timeout])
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
  // Cache-Control: private, no-store… cuando se escriben cookies de sesión,
  // para que ninguna CDN o proxy inverso guarde la respuesta con Set-Cookie.
  let sessionHeaders: SessionHeaders = {}

  const supabase = createServerClient(env.url, env.anonKey, {
    global: {
      fetch: fetchWithDeadline(AbortSignal.timeout(SUPABASE_FETCH_TIMEOUT_MS)),
    },
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
        sessionHeaders = { ...sessionHeaders, ...headers }
        Object.entries(sessionHeaders).forEach(([key, value]) =>
          supabaseResponse.headers.set(key, value)
        )
      },
    },
  })

  // Refresca la sesión si ha caducado (lo necesitan los Server Components).
  // Si Supabase falla o tarda, la petición sigue sin usuario.
  const user = await getUserSafely(() => supabase.auth.getUser())

  // /cuenta exige sesión: sin usuario verificado, a /login?next=…
  if (!user && isProtectedPath(request.nextUrl.pathname)) {
    return redirectToLogin(request, { response: supabaseResponse, headers: sessionHeaders })
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
