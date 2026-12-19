'use client'

import 'katex/dist/katex.min.css'
import './visor.css'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Aviso } from '@/components/aviso'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { buttonVariants } from '@/components/ui/button'
import { hasTemaAccess } from '@/lib/access'
import { useSession } from '@/lib/auth/session'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { getOposicion, temaHref, type OposicionSlug } from '@/lib/oposiciones'
import { temaSlugSchema } from '@/lib/schemas'
import { toDataError } from '@/lib/supabase/errors'
import { temaConTest, temaDisponible, type TemaResumen, type Temario } from '@/lib/temario'
import { LlamadaTest } from '@/components/tests/llamada-test'
import { useTemario } from '@/lib/use-temario'
import { cn } from '@/lib/utils'
import { useModoVisor } from '@/lib/personalizacion/modo-visor'
import { BarraAnadir } from './barra-anadir'
import { SidebarSummary } from './sidebar-summary'
import { SidebarToc } from './sidebar-toc'
import { downloadTemaContent, type TemaContent } from './tema-content'
import { TemaSkeleton } from './tema-skeleton'
import { TemaViewer } from './tema-viewer'
import { FinDeTema, ViewerHeader } from './viewer-header'
import { SCROLL_CONTAINER_ID } from './progress-tracker'

type ContentState =
  | { status: 'loading' }
  | { status: 'ready'; content: TemaContent }
  | { status: 'forbidden' }
  | { status: 'error'; message: string }

/**
 * Descarga el contenido del tema con la sesión de `userId`. El resultado va
 * ligado a usuario, tema y versión: si cambia cualquiera (p. ej. se cierra la
 * sesión), el contenido anterior deja de mostrarse en el acto.
 */
function useTemaContent(
  userId: string | null,
  tema: Pick<TemaResumen, 'id' | 'storage_path' | 'content_updated_at'> | null,
  reload: number,
): ContentState {
  const storagePath = tema?.storage_path ?? null
  const key = userId && tema && storagePath ? `${userId}|${tema.id}|${storagePath}|${tema.content_updated_at ?? ''}|${reload}` : null
  const [result, setResult] = useState<{ key: string; state: ContentState } | null>(null)

  useEffect(() => {
    if (!key || !storagePath) return
    let cancelled = false
    downloadTemaContent(storagePath).then(
      (content) => {
        if (!cancelled) setResult({ key, state: { status: 'ready', content } })
      },
      (error: unknown) => {
        if (cancelled) return
        const dataError = toDataError(error)
        // El almacén responde "no encontrado" también cuando no hay permiso.
        const state: ContentState =
          dataError.kind === 'not_found' || dataError.kind === 'forbidden'
            ? { status: 'forbidden' }
            : { status: 'error', message: dataError.message }
        setResult({ key, state })
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, storagePath])

  return key && result?.key === key ? result.state : { status: 'loading' }
}

function bloqueDe(temario: Temario, tema: TemaResumen) {
  return temario.bloques.find((b) => b.temas.some((t) => t.id === tema.id)) ?? null
}

/** Temas vecinos con contenido, para pasar al anterior o al siguiente. */
function vecinos(temario: Temario, tema: TemaResumen) {
  const legibles = temario.temas.filter((t) => temaDisponible(t) || t.id === tema.id)
  const i = legibles.findIndex((t) => t.id === tema.id)
  const pick = (t: TemaResumen | undefined) => (t ? { slug: t.slug, titulo: t.titulo } : null)
  return { anterior: pick(legibles[i - 1]), siguiente: pick(legibles[i + 1]) }
}

const ACCION_PRINCIPAL = cn(buttonVariants(), 'bg-acento text-acento-foreground [a]:hover:bg-acento/90 hover:bg-acento/90')

/**
 * Visor de un tema: /<oposicion>/tema/?t=<slug>. Es una sola página estática
 * por oposición; el tema sale de la URL, así que un tema nuevo no obliga a
 * recompilar la web.
 */
export function TemaPage({ oposicion }: { oposicion: OposicionSlug }) {
  const searchParams = useSearchParams()
  const slug = searchParams.get('t') ?? ''
  const slugValido = temaSlugSchema.safeParse(slug).success
  const info = getOposicion(oposicion)
  const session = useSession()
  const [reload, setReload] = useState(0)
  const [modo, setModo] = useModoVisor()
  const temarioState = useTemario(oposicion, reload)

  const temario = temarioState.status === 'ready' ? temarioState.temario : null
  const tema = (slugValido && temario?.temas.find((t) => t.slug === slug)) || null
  const signedIn = session.status === 'signed-in' ? session.user : null
  const roleKnown = session.role !== null
  const role = session.role === 'premium' || session.role === 'free' ? session.role : null
  // Si el rol no se ha podido leer, se intenta igualmente: decide el almacén.
  const puedeIntentar =
    !!tema && temaDisponible(tema) && !!signedIn && roleKnown && (role === null || hasTemaAccess(role, tema))
  const content = useTemaContent(puedeIntentar ? signedIn.id : null, puedeIntentar ? tema : null, reload)

  useEffect(() => {
    if (tema) document.title = `${tema.titulo} — ${info?.nombre ?? 'Temario'}`
  }, [tema, info])

  const volverAlTemario = (
    <Link href={`/${oposicion}/`} className={buttonVariants({ variant: 'outline' })}>
      Volver al temario
    </Link>
  )
  const reintentar = (
    <button type="button" className={ACCION_PRINCIPAL} onClick={() => setReload((n) => n + 1)}>
      Reintentar
    </button>
  )

  if (!slugValido) {
    return (
      <Aviso titulo="Tema no encontrado" acciones={volverAlTemario}>
        <p>La dirección no corresponde a ningún tema.</p>
      </Aviso>
    )
  }
  if (temarioState.status === 'unconfigured' || session.status === 'unconfigured') {
    return <AvisoSinConexion />
  }
  if (temarioState.status === 'loading' || session.status === 'loading') return <TemaSkeleton />
  if (temarioState.status === 'error') {
    return (
      <Aviso titulo="No se ha podido cargar el tema" role="alert" acciones={<>{reintentar}{volverAlTemario}</>}>
        <p>{temarioState.message}</p>
      </Aviso>
    )
  }
  if (!temario || !tema) {
    return (
      <Aviso titulo="Tema no encontrado" acciones={volverAlTemario}>
        <p>Este tema no existe en el temario de {info?.nombre ?? 'esta oposición'}.</p>
      </Aviso>
    )
  }
  if (!temaDisponible(tema)) {
    return (
      <Aviso titulo={tema.titulo} acciones={volverAlTemario}>
        <p>Este tema está en preparación. Aparecerá aquí en cuanto esté listo.</p>
      </Aviso>
    )
  }
  if (!signedIn) {
    const next = temaHref(oposicion, tema.slug)
    return (
      <Aviso
        titulo={tema.titulo}
        acciones={
          <>
            <Link href={`/login/?next=${encodeURIComponent(next)}`} className={ACCION_PRINCIPAL}>
              Iniciar sesión
            </Link>
            {volverAlTemario}
          </>
        }
      >
        <p>Inicia sesión para leer este tema.</p>
      </Aviso>
    )
  }
  if (!roleKnown) return <TemaSkeleton />
  if (!puedeIntentar || content.status === 'forbidden') {
    return (
      <Aviso titulo={tema.titulo} acciones={volverAlTemario}>
        <p>Tu cuenta no tiene permiso para leer este tema.</p>
      </Aviso>
    )
  }
  if (content.status === 'loading') return <TemaSkeleton />
  if (content.status === 'error') {
    return (
      <Aviso titulo={tema.titulo} role="alert" acciones={<>{reintentar}{volverAlTemario}</>}>
        <p>No se ha podido cargar el contenido: {content.message}</p>
      </Aviso>
    )
  }

  const { anterior, siguiente } = vecinos(temario, tema)
  const userRole = role ?? 'free'
  const bloque = bloqueDe(temario, tema)
  const kicker = [IDENTIDAD[oposicion].corto, bloque?.titulo].filter(Boolean).join(' · ')
  // Formato 2: el tema va sin preguntas y su test está en el apartado Tests.
  const preguntasTest = content.content.formato === 2 ? (content.content.preguntas ?? tema.num_preguntas) : 0

  // Modo amplio (solo desde md): «libro con margen». Lo que manda es el ancho
  // del visor (container queries en visor.css), que puede ser más estrecho que
  // la ventana (barra lateral de secciones): con sitio, texto y una columna de
  // margen con los recuadros cortos; con algo menos, una columna con las tablas
  // a lo ancho; si no, como el modo página.
  const amplio = modo === 'amplio'
  const ancho = amplio ? 'visor-ancho max-w-[47rem] md:max-w-[88rem]' : 'max-w-[47rem]'

  return (
    <div
      data-oposicion={oposicion}
      data-modo={modo}
      className="visor-tema relative flex h-[calc(100vh-var(--nav-height,4rem))] overflow-hidden"
    >
      <SidebarToc temaId={tema.id} canAnnotate amplio={amplio} />

      <div className="visor-scroll min-w-0 flex-1 overflow-y-auto" id={SCROLL_CONTAINER_ID}>
        <ViewerHeader
          key={tema.id}
          oposicion={oposicion}
          temaId={tema.id}
          titulo={tema.titulo}
          numero={bloque ? tema.numero : null}
          kicker={kicker}
          ejercicio={bloque?.descripcion ?? null}
          canAnnotate
          anterior={anterior}
          siguiente={siguiente}
          modo={modo}
          onCambiarModo={setModo}
          ancho={ancho}
        />
        <BarraAnadir variante="escritorio" amplio={amplio} ancho={ancho} />
        <div className={cn('mx-auto px-3 pt-6 pb-28 sm:px-5 md:pb-16', ancho, amplio && 'visor-lectura md:px-8 lg:px-12')}>
          <TemaViewer
            slug={tema.slug}
            temaId={tema.id}
            titulo={tema.titulo}
            content={content.content}
            userRole={userRole}
            canAnnotate
          />
          {preguntasTest > 0 && temaConTest(tema) && (
            <LlamadaTest oposicion={oposicion} temaSlug={tema.slug} preguntas={preguntasTest} />
          )}
          <FinDeTema key={tema.id} oposicion={oposicion} temaId={tema.id} anterior={anterior} siguiente={siguiente} />
        </div>
      </div>

      <SidebarSummary key={tema.id} temaId={tema.id} canAnnotate isAuthenticated amplio={amplio} />
      <BarraAnadir variante="movil" />
    </div>
  )
}
