'use client'

import { useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Info, RotateCcw, X } from 'lucide-react'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { InsigniaTema } from '@/components/identidad/insignia-tema'
import { Pie } from '@/components/identidad/pie'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { buttonVariants } from '@/components/ui/button'
import { useSession } from '@/lib/auth/session'
import { temaHref, type OposicionInfo } from '@/lib/oposiciones'
import { agruparPorBloqueYTema, apartadosDeOposicion, type ApartadoConTema } from '@/lib/repaso/datos'
import { resolverAncla, useIndicesTemas, type IndiceTema } from '@/lib/repaso/indices'
import {
  claveApartado,
  marcarRepasado,
  quitarApartado,
  recargarRepaso,
  useRepasoSesion,
  useRepasoStore,
  volverAPendiente,
} from '@/lib/repaso/store'
import { useTemario } from '@/lib/use-temario'
import { cn } from '@/lib/utils'
import { IconoRepaso } from './icono-repaso'

const ACCION_PRINCIPAL = cn(buttonVariants(), 'bg-acento text-acento-foreground [a]:hover:bg-acento/90 hover:bg-acento/90')
const ACCION_SECUNDARIA = buttonVariants({ variant: 'outline' })

/** Botones de cada apartado: compactos, con zona táctil de 40 px de alto en móvil. */
const BOTON_FILA =
  'inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-md px-2 max-[23.4375rem]:px-1 text-sm max-[23.4375rem]:text-[0.8125rem] sm:gap-1.5 sm:px-2.5 font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring sm:h-8 aria-disabled:cursor-progress aria-disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0'

/** «hoy», «ayer» o la fecha corta (con el año si no es el actual). */
function fechaCorta(iso: string | null): string {
  if (!iso) return ''
  const fecha = new Date(iso)
  if (Number.isNaN(fecha.getTime())) return ''
  const hoy = new Date()
  const dia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diferencia = Math.round((dia(hoy) - dia(fecha)) / 86_400_000)
  if (diferencia === 0) return 'hoy'
  if (diferencia === 1) return 'ayer'
  return `el ${new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    ...(fecha.getFullYear() !== hoy.getFullYear() ? { year: 'numeric' } : {}),
  }).format(fecha)}`
}

/**
 * Tras quitar una fila de la lista, el foco pasa a la siguiente (o a la
 * anterior, o al título de la lista) para no perderse con el teclado.
 */
function useFocoTrasQuitar(contenedor: React.RefObject<HTMLElement | null>, respaldo: string) {
  return (fila: HTMLElement | null) => {
    const filas = Array.from(contenedor.current?.querySelectorAll<HTMLElement>('[data-fila-repaso]') ?? [])
    const i = fila ? filas.indexOf(fila) : -1
    const destino = (i >= 0 && (filas[i + 1] ?? filas[i - 1])) || null
    const id = destino?.id ?? null
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = id ? document.getElementById(id)?.querySelector<HTMLElement>('[data-foco]') : null
        ;(el ?? document.getElementById(respaldo) ?? document.getElementById('taller-pendientes'))?.focus()
      }),
    )
  }
}

/** Taller del repaso de una oposición: /<oposicion>/repaso/. */
export function TallerRepaso({ oposicion }: { oposicion: OposicionInfo }) {
  useRepasoSesion()
  const session = useSession()
  const [reload, setReload] = useState(0)
  const temarioState = useTemario(oposicion.slug, reload)
  const carga = useRepasoStore((s) => s.carga)
  const filas = useRepasoStore((s) => s.filas)
  const { corto } = IDENTIDAD[oposicion.slug]

  const temario = temarioState.status === 'ready' ? temarioState.temario : null
  const apartados = useMemo(() => (temario ? apartadosDeOposicion(temario, filas) : []), [temario, filas])
  const pendientes = apartados.filter((a) => a.fila.estado === 'pendiente')
  const repasados = apartados
    .filter((a) => a.fila.estado === 'repasado')
    .sort((a, b) => (b.fila.repasado_at ?? '').localeCompare(a.fila.repasado_at ?? ''))

  const temasConApartados = useMemo(() => {
    const vistos = new Map<number, ApartadoConTema['tema']>()
    for (const a of apartados) vistos.set(a.tema.id, a.tema)
    return [...vistos.values()]
  }, [apartados])
  const indices = useIndicesTemas(temasConApartados)

  const signedIn = session.status === 'signed-in'
  const listo = signedIn && temario !== null && carga === 'listo'
  const temarioHref = `/${oposicion.slug}/`

  let cuerpo: ReactNode
  if (session.status === 'unconfigured' || temarioState.status === 'unconfigured') {
    return <AvisoSinConexion />
  } else if (session.status === 'loading') {
    cuerpo = <Esqueleto />
  } else if (!signedIn) {
    cuerpo = (
      <AvisoTaller
        titulo="Inicia sesión para usar el taller"
        className="py-10"
        acciones={
          <>
            <Link
              href={`/login/?next=${encodeURIComponent(`/${oposicion.slug}/repaso/`)}`}
              className={ACCION_PRINCIPAL}
            >
              Iniciar sesión
            </Link>
            <Link href={temarioHref} className={ACCION_SECUNDARIA}>
              Ir al temario
            </Link>
          </>
        }
      >
        <p>
          Aquí se guardan los apartados de los temas que quieres repasar. Con tu cuenta los tienes en
          cualquier dispositivo.
        </p>
      </AvisoTaller>
    )
  } else if (temarioState.status === 'error') {
    cuerpo = (
      <AvisoTaller
        titulo="No se ha podido cargar el temario"
        role="alert"
        className="py-10"
        acciones={
          <button type="button" className={ACCION_PRINCIPAL} onClick={() => setReload((n) => n + 1)}>
            Reintentar
          </button>
        }
      >
        <p>{temarioState.message}</p>
      </AvisoTaller>
    )
  } else if (carga === 'error') {
    cuerpo = (
      <AvisoTaller
        titulo="No se ha podido cargar el Taller del repaso"
        role="alert"
        className="py-10"
        acciones={
          <button type="button" className={ACCION_PRINCIPAL} onClick={() => void recargarRepaso()}>
            Reintentar
          </button>
        }
      >
        <p>Comprueba tu conexión e inténtalo de nuevo.</p>
      </AvisoTaller>
    )
  } else if (temarioState.status === 'missing') {
    cuerpo = (
      <p className="text-muted-foreground" role="status">
        El temario de esta oposición todavía no está publicado.
      </p>
    )
  } else if (!listo) {
    cuerpo = <Esqueleto />
  } else if (apartados.length === 0) {
    cuerpo = <EstadoVacio temarioHref={temarioHref} />
  } else {
    cuerpo = (
      <>
        <ListaPendientes oposicion={oposicion.slug} apartados={pendientes} indices={indices} />
        {repasados.length > 0 && (
          <ListaRepasados oposicion={oposicion.slug} apartados={repasados} indices={indices} />
        )}
      </>
    )
  }

  return (
    <div data-oposicion={oposicion.slug} className="flex min-h-[calc(100vh-4rem)] flex-col">
      <header className="banda-marina">
        <div className="container mx-auto max-w-5xl px-4 pt-5 pb-7 sm:pb-9">
          <Link
            href={temarioHref}
            className="inline-flex items-center gap-1.5 rounded text-sm text-white/85 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-ambar/70"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Volver al temario
          </Link>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-[0.18em] text-melocoton uppercase">{corto}</p>
              <h1 className="titulo-fuego mt-2 text-[2.125rem] sm:text-[3rem]">Taller del repaso</h1>
              <p className="mt-3 max-w-2xl text-melocoton">Los apartados que te has guardado para repasar.</p>
            </div>
            {listo && apartados.length > 0 && (
              <p className="font-heading leading-tight" role="status">
                <span className="block text-3xl font-black text-ambar tabular-nums">{pendientes.length}</span>
                <span className="text-sm text-white/85">
                  {pendientes.length === 1 ? 'pendiente' : 'pendientes'}
                  {repasados.length > 0 && ` · ${repasados.length} ${repasados.length === 1 ? 'repasado' : 'repasados'}`}
                </span>
              </p>
            )}
          </div>
        </div>
      </header>
      <div className="franja-peligro" aria-hidden="true" />

      <div className="container mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-10">{cuerpo}</div>

      <Pie izquierda={`${corto} · ${oposicion.organismo}`} derecha="Taller del repaso" />
    </div>
  )
}

/** Como Aviso, pero con h2: la página ya tiene su h1 en la banda. */
function AvisoTaller({
  titulo,
  children,
  acciones,
  role = 'status',
  className,
}: {
  titulo: string
  children?: ReactNode
  acciones?: ReactNode
  role?: 'alert' | 'status'
  className?: string
}) {
  return (
    <div className={cn('mx-auto max-w-xl px-4 text-center', className)}>
      <h2 className="mb-3 font-heading text-2xl font-extrabold tracking-tight text-titulo">{titulo}</h2>
      {children && (
        <div className="space-y-2 text-muted-foreground" role={role}>
          {children}
        </div>
      )}
      {acciones && <div className="mt-8 flex flex-wrap justify-center gap-3">{acciones}</div>}
    </div>
  )
}

function Esqueleto() {
  return (
    <div className="space-y-3" aria-busy="true">
      <span className="sr-only" role="status">
        Cargando el Taller del repaso…
      </span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
      ))}
    </div>
  )
}

function EstadoVacio({ temarioHref }: { temarioHref: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-dashed border-input bg-card px-6 py-10 text-center">
      <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-accent text-acento-texto">
        <IconoRepaso lleno={false} className="size-7" />
      </span>
      <h2 className="font-heading text-xl font-extrabold text-titulo">Aún no tienes apartados que repasar</h2>
      <p className="mt-3 text-muted-foreground">
        Mientras lees un tema, pulsa el marcapáginas{' '}
        <IconoRepaso lleno={false} className="inline size-4 align-[-0.125em] text-foreground" /> que hay junto a
        cada apartado del índice o junto a su título. Se rellena{' '}
        <IconoRepaso lleno className="inline size-4 align-[-0.125em] text-acento-texto" /> y el apartado aparece
        aquí, ordenado por bloque y tema.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        Cuando lo repases, márcalo como repasado; si vuelve a costarte, devuélvelo a pendientes.
      </p>
      <Link href={temarioHref} className={cn(ACCION_PRINCIPAL, 'mt-6')}>
        Ir al temario
      </Link>
    </div>
  )
}

function useOcupado(a: ApartadoConTema): boolean {
  return useRepasoStore((s) => !!s.ocupados[claveApartado(a.fila.tema_id, a.fila.ancla)])
}

/** Enlace al apartado y, si ya no está en el tema, el aviso discreto. */
function destinoApartado(oposicion: string, a: ApartadoConTema, indice: IndiceTema | undefined) {
  const ancla = resolverAncla(indice, a.fila.ancla, a.fila.titulo)
  const base = temaHref(oposicion, a.tema.slug)
  return {
    href: ancla === null ? base : `${base}#${ancla ?? a.fila.ancla}`,
    perdido: ancla === null,
  }
}

function AvisoPerdido() {
  return (
    <p className="mt-1 flex items-start gap-1.5 text-[0.8125rem] leading-snug text-muted-foreground">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      Este apartado ya no aparece en el tema (puede que haya cambiado su título). El enlace te lleva al
      principio del tema.
    </p>
  )
}

// ── Pendientes ────────────────────────────────────────────────────────────────

function ListaPendientes({
  oposicion,
  apartados,
  indices,
}: {
  oposicion: string
  apartados: ApartadoConTema[]
  indices: Map<number, IndiceTema>
}) {
  const contenedor = useRef<HTMLElement>(null)
  const enfocar = useFocoTrasQuitar(contenedor, 'taller-pendientes')
  const grupos = agruparPorBloqueYTema(apartados)

  return (
    <section ref={contenedor} aria-labelledby="taller-pendientes">
      <h2
        id="taller-pendientes"
        tabIndex={-1}
        className="mb-5 font-heading text-[1.375rem] font-extrabold text-titulo outline-none"
      >
        Por repasar
      </h2>
      {apartados.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input px-4 py-5 text-muted-foreground" role="status">
          Lo tienes todo repasado. Cuando quieras volver sobre algo, añádelo desde el tema o pásalo a pendientes
          desde «Repasados».
        </p>
      ) : (
        grupos.map(({ bloque, temas }) => (
          <section key={bloque.id} aria-labelledby={`taller-bloque-${bloque.slug}`} className="mb-10">
            <div className="rounded-r-[4px] border-l-[6px] border-acento bg-marino px-4 py-2.5">
              <h3
                id={`taller-bloque-${bloque.slug}`}
                className="font-heading text-sm font-black tracking-[0.02em] text-white uppercase"
              >
                {bloque.titulo}
              </h3>
            </div>
            {temas.map(({ tema, apartados: delTema }) => (
              <article key={tema.id} aria-labelledby={`taller-tema-${tema.id}`} className="separador-trazo py-4">
                <h4 id={`taller-tema-${tema.id}`} className="flex flex-wrap items-start gap-x-2.5 gap-y-1.5">
                  <InsigniaTema numero={tema.numero} className="mt-px" />
                  <Link
                    href={temaHref(oposicion, tema.slug)}
                    className="min-w-0 basis-56 grow rounded font-heading text-[1.0625rem] leading-snug font-extrabold text-titulo decoration-2 underline-offset-[3px] outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                  >
                    {tema.titulo}
                  </Link>
                </h4>
                <ul className="mt-2.5 space-y-1">
                  {delTema.map((a) => (
                    <FilaPendiente
                      key={a.fila.id}
                      oposicion={oposicion}
                      apartado={a}
                      indice={indices.get(a.tema.id)}
                      alQuitar={enfocar}
                    />
                  ))}
                </ul>
              </article>
            ))}
          </section>
        ))
      )}
    </section>
  )
}

const SANGRIA: Record<number, string> = { 2: '', 3: 'sm:ml-5', 4: 'sm:ml-10' }

function FilaPendiente({
  oposicion,
  apartado: a,
  indice,
  alQuitar,
}: {
  oposicion: string
  apartado: ApartadoConTema
  indice: IndiceTema | undefined
  alQuitar: (fila: HTMLElement | null) => void
}) {
  const ref = useRef<HTMLLIElement>(null)
  const ocupado = useOcupado(a)
  const esLocal = a.fila.id.startsWith('local-')
  const bloqueado = ocupado || esLocal
  const { href, perdido } = destinoApartado(oposicion, a, indice)

  function accion(fn: () => Promise<boolean>) {
    if (bloqueado) return
    alQuitar(ref.current)
    void fn()
  }

  return (
    <li
      ref={ref}
      id={`repaso-${a.fila.id}`}
      data-fila-repaso=""
      className={cn(
        'flex flex-col gap-x-4 gap-y-1.5 rounded-lg px-2 py-2.5 hover:bg-accent/40 sm:px-3 md:flex-row md:items-center',
        SANGRIA[a.fila.nivel] ?? '',
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-start gap-2">
          <span
            aria-hidden="true"
            className={cn(
              'mt-[0.55em] block shrink-0 rounded-full bg-acento',
              a.fila.nivel === 2 ? 'size-2' : 'size-1.5 opacity-70',
            )}
          />
          <span className={cn('leading-snug', a.fila.nivel === 2 ? 'font-semibold' : '')}>{a.fila.titulo}</span>
        </p>
        {perdido && <AvisoPerdido />}
      </div>
      <div className="-ml-2 flex flex-wrap items-center gap-0.5 sm:-ml-2.5 sm:gap-1 md:ml-0 md:shrink-0">
        <Link
          href={href}
          data-foco=""
          className={cn(BOTON_FILA, 'text-acento-texto hover:bg-accent')}
          aria-label={`Ir al apartado “${a.fila.titulo}”`}
        >
          Ir al apartado
          <ArrowRight aria-hidden="true" className="max-sm:hidden" />
        </Link>
        <button
          type="button"
          className={cn(BOTON_FILA, 'text-foreground hover:bg-accent')}
          aria-disabled={bloqueado || undefined}
          aria-label={`Ya he repasado “${a.fila.titulo}”`}
          onClick={() => accion(() => marcarRepasado(a.fila.id, { conDeshacer: true }))}
        >
          {/* Por debajo de 375 px, sin el icono: así las tres acciones caben en una línea. */}
          <Check aria-hidden="true" className="max-[23.4375rem]:hidden" />
          Ya lo he repasado
        </button>
        <button
          type="button"
          className={cn(BOTON_FILA, 'text-muted-foreground hover:bg-accent hover:text-foreground')}
          aria-disabled={bloqueado || undefined}
          aria-label={`Quitar “${a.fila.titulo}” del Taller del repaso`}
          title="Quitar del Taller del repaso"
          onClick={() => accion(() => quitarApartado(a.fila.id, { conDeshacer: true }))}
        >
          <X aria-hidden="true" />
          {/* En móvil solo el aspa (el nombre lo da aria-label), para que quepa en una línea. */}
          <span className="max-sm:hidden">Quitar</span>
        </button>
      </div>
    </li>
  )
}

// ── Repasados ─────────────────────────────────────────────────────────────────

function ListaRepasados({
  oposicion,
  apartados,
  indices,
}: {
  oposicion: string
  apartados: ApartadoConTema[]
  indices: Map<number, IndiceTema>
}) {
  const contenedor = useRef<HTMLDetailsElement>(null)
  const enfocar = useFocoTrasQuitar(contenedor, 'taller-repasados')

  return (
    <details ref={contenedor} className="group mt-4 rounded-xl border border-border bg-card">
      <summary
        id="taller-repasados"
        className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3.5 font-heading text-lg font-extrabold text-titulo outline-none select-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
      >
        <span>
          Repasados <span className="font-sans text-base font-semibold text-muted-foreground">({apartados.length})</span>
        </span>
        <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="border-t border-border px-2 py-2 sm:px-3">
        {apartados.map((a) => (
          <FilaRepasada
            key={a.fila.id}
            oposicion={oposicion}
            apartado={a}
            indice={indices.get(a.tema.id)}
            alQuitar={enfocar}
          />
        ))}
      </ul>
    </details>
  )
}

function FilaRepasada({
  oposicion,
  apartado: a,
  indice,
  alQuitar,
}: {
  oposicion: string
  apartado: ApartadoConTema
  indice: IndiceTema | undefined
  alQuitar: (fila: HTMLElement | null) => void
}) {
  const ref = useRef<HTMLLIElement>(null)
  const ocupado = useOcupado(a)
  const { href, perdido } = destinoApartado(oposicion, a, indice)

  function accion(fn: () => Promise<boolean>) {
    if (ocupado) return
    alQuitar(ref.current)
    void fn()
  }

  return (
    <li
      ref={ref}
      id={`repaso-${a.fila.id}`}
      data-fila-repaso=""
      className="separador-trazo flex flex-col gap-x-4 gap-y-1.5 px-2 py-3 last:border-b-0 md:flex-row md:items-center"
    >
      <div className="min-w-0 flex-1">
        <Link
          href={href}
          data-foco=""
          className="rounded leading-snug font-medium underline-offset-[3px] outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {a.fila.titulo}
        </Link>
        <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
          Tema {a.tema.numero} · {a.tema.titulo} ·{' '}
          <span className="whitespace-nowrap">
            <Check className="inline size-3.5 align-[-0.15em] text-exito" aria-hidden="true" /> Repasado{' '}
            <time dateTime={a.fila.repasado_at ?? undefined}>{fechaCorta(a.fila.repasado_at)}</time>
          </span>
        </p>
        {perdido && <AvisoPerdido />}
      </div>
      <div className="-ml-2 flex flex-wrap items-center gap-0.5 sm:-ml-2.5 sm:gap-1 md:ml-0 md:shrink-0">
        <button
          type="button"
          className={cn(BOTON_FILA, 'text-foreground hover:bg-accent')}
          aria-disabled={ocupado || undefined}
          aria-label={`Volver a repasar “${a.fila.titulo}”`}
          onClick={() => accion(() => volverAPendiente(a.fila.id, { conDeshacer: true }))}
        >
          <RotateCcw aria-hidden="true" />
          Volver a repasar
        </button>
        <button
          type="button"
          className={cn(BOTON_FILA, 'text-muted-foreground hover:bg-accent hover:text-foreground')}
          aria-disabled={ocupado || undefined}
          aria-label={`Quitar “${a.fila.titulo}” del Taller del repaso`}
          title="Quitar del Taller del repaso"
          onClick={() => accion(() => quitarApartado(a.fila.id, { conDeshacer: true }))}
        >
          <X aria-hidden="true" />
          {/* En móvil solo el aspa (el nombre lo da aria-label), para que quepa en una línea. */}
          <span className="max-sm:hidden">Quitar</span>
        </button>
      </div>
    </li>
  )
}
