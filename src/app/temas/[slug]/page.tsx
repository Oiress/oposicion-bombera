import { cache, Suspense } from 'react'
import { notFound, unstable_rethrow } from 'next/navigation'
import type { Metadata } from 'next'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { isSupabaseConfigured } from '@/lib/supabase/env'
import { withTimeout } from '@/lib/supabase/timeout'
import { TemaViewer } from '@/components/tema/tema-viewer'
import { SidebarToc } from '@/components/tema/sidebar-toc'
import { SidebarSummary } from '@/components/tema/sidebar-summary'
import { ViewerHeader } from '@/components/tema/viewer-header'
import type { Tema, UserRole } from '@/types/database'
import { getUserRole, hasTemaAccess } from '@/lib/access'
import { temaSlugSchema } from '@/lib/schemas'
import { TemaSkeleton } from './tema-skeleton'

interface TemaPageProps {
  params: Promise<{ slug: string }>
}

type TemaRow = Pick<Tema, 'id' | 'slug' | 'titulo' | 'published' | 'preview_for_free'>

type TemaLookup =
  | { status: 'found'; tema: TemaRow }
  | { status: 'not_found' }
  | { status: 'unavailable' }

/**
 * Busca el tema publicado por slug. Se comparte entre generateMetadata y la
 * página (React cache: una sola consulta por petición). Sin variables de
 * Supabase, con error o si tarda, 'unavailable'.
 */
const lookupTema = cache(async (slug: string): Promise<TemaLookup> => {
  // Un slug con formato imposible no puede existir: 404 sin tocar la base de datos.
  if (!temaSlugSchema.safeParse(slug).success) return { status: 'not_found' }
  if (!isSupabaseConfigured()) return { status: 'unavailable' }

  try {
    const supabase = await createSupabaseServerClient()
    const { data, error } = await withTimeout(
      supabase
        .from('temas')
        .select('id, slug, titulo, published, preview_for_free')
        .eq('slug', slug)
        .maybeSingle(),
      '[temas/slug] tema'
    )
    if (error) {
      console.error('[temas/slug] Error al cargar el tema:', { slug, code: error.code, message: error.message })
      return { status: 'unavailable' }
    }
    if (!data || !data.published) return { status: 'not_found' }
    return { status: 'found', tema: data }
  } catch (error) {
    // Deja pasar los errores internos de Next (p. ej. el de cookies() al prerenderizar).
    unstable_rethrow(error)
    console.error('[temas/slug] Error al cargar el tema:', error)
    return { status: 'unavailable' }
  }
})

/**
 * Rol del visitante: 'guest' sin sesión (o si no se puede comprobar) y, con
 * sesión, el de su perfil ('free' si la lectura falla o tarda).
 */
async function getViewerRole(): Promise<'guest' | UserRole> {
  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
  let userId: string
  try {
    supabase = await createSupabaseServerClient()
    const {
      data: { user },
    } = await withTimeout(supabase.auth.getUser(), '[temas/slug] getUser')
    if (!user) return 'guest'
    userId = user.id
  } catch (error) {
    unstable_rethrow(error)
    console.error('[temas/slug] No se pudo obtener el usuario:', error)
    return 'guest'
  }

  try {
    return await withTimeout(getUserRole(supabase, userId), '[temas/slug] rol')
  } catch (error) {
    unstable_rethrow(error)
    console.error('[temas/slug] No se pudo leer el rol:', error)
    return 'free'
  }
}

export async function generateMetadata({ params }: TemaPageProps): Promise<Metadata> {
  const { slug } = await params
  const lookup = await lookupTema(slug)
  return {
    title: lookup.status === 'found' ? `${lookup.tema.titulo} — CEIS Murcia` : 'Tema — CEIS Murcia',
  }
}

export default async function TemaPage({ params }: TemaPageProps) {
  const { slug } = await params

  // Antes de abrir ningún <Suspense>: así notFound() todavía puede responder
  // con un 404 real (después de empezar el streaming el código ya es 200).
  const lookup = await lookupTema(slug)
  if (lookup.status === 'not_found') notFound()

  if (lookup.status === 'unavailable') {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="mb-3 text-2xl font-bold tracking-tight">Tema</h1>
        <p className="text-muted-foreground" role="status">
          Ahora mismo no podemos mostrar este tema. Inténtalo de nuevo en unos minutos.
        </p>
      </div>
    )
  }

  return (
    <Suspense fallback={<TemaSkeleton />}>
      <TemaView slug={slug} tema={lookup.tema} />
    </Suspense>
  )
}

async function TemaView({ slug, tema }: { slug: string; tema: TemaRow }) {
  const userRole = await getViewerRole()

  // Regla única de acceso (src/lib/access.ts); los invitados no anotan
  const canAnnotate = userRole !== 'guest' && hasTemaAccess(userRole, tema)

  return (
    <div className="flex h-[calc(100vh-var(--nav-height,4rem))] overflow-hidden relative">
      <SidebarToc canAnnotate={canAnnotate} />

      <div className="flex-1 overflow-y-auto" id="content-scroll-container">
        <div className="max-w-3xl mx-auto px-4 py-10">
          <ViewerHeader titulo={tema.titulo} canAnnotate={canAnnotate} />
          <TemaViewer
            slug={slug}
            temaId={tema.id}
            userRole={userRole}
            canAnnotate={canAnnotate}
          />
        </div>
      </div>

      <SidebarSummary
        temaId={tema.id}
        canAnnotate={canAnnotate}
        isAuthenticated={userRole !== 'guest'}
      />
    </div>
  )
}
