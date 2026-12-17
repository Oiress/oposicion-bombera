'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronRight, Layers, ListChecks, RotateCcw, Timer } from 'lucide-react'
import { Aviso } from '@/components/aviso'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { Emblema } from '@/components/identidad/emblema'
import { InsigniaTema } from '@/components/identidad/insignia-tema'
import { Pie } from '@/components/identidad/pie'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { useSession } from '@/lib/auth/session'
import type { OposicionInfo } from '@/lib/oposiciones'
import { temaConTest, type BloqueConTemas, type Temario } from '@/lib/temario'
import { listarEnCurso } from '@/lib/tests/en-curso'
import type { NotaTema } from '@/lib/tests/intentos'
import { esApto, formatoDuracion, formatoNota } from '@/lib/tests/nota'
import { hacerTestHref, resultadoHref } from '@/lib/tests/rutas'
import { BLOQUE_CANTIDAD_POR_DEFECTO, BLOQUE_CANTIDADES, SIMULACROS, totalSimulacro } from '@/lib/tests/seleccion'
import { MODO_LABEL } from '@/lib/tests/tipos'
import { tituloIntento } from '@/lib/tests/titulos'
import { useHistorial, useMejoresNotas, type HistorialState } from '@/lib/tests/use-notas'
import { useTemario } from '@/lib/use-temario'
import { cn } from '@/lib/utils'
import { ACCION_PRINCIPAL, ACCION_SECUNDARIA } from './estilos'
import { Segmentado } from './segmentado'

/** Portada del apartado de tests: /<oposicion>/tests/. */
export function TestsPortada({ oposicion }: { oposicion: OposicionInfo }) {
  const [reload, setReload] = useState(0)
  const temarioState = useTemario(oposicion.slug, reload)
  const session = useSession()
  const temario = temarioState.status === 'ready' ? temarioState.temario : null
  const userId = session.status === 'signed-in' ? (session.user?.id ?? null) : null
  const oposicionId = temario?.oposicion.id ?? null
  const notas = useMejoresNotas(userId, oposicionId)
  const historial = useHistorial(userId, oposicionId)
  const { corto } = IDENTIDAD[oposicion.slug]

  const conTest = temario?.temas.filter(temaConTest) ?? []
  const aprobados = notas ? conTest.filter((t) => esApto(notas.get(t.id)?.mejor ?? 0)).length : null

  if (temarioState.status === 'unconfigured') return <AvisoSinConexion />

  const proximamente =
    temarioState.status === 'missing' || (temario !== null && conTest.length === 0)

  return (
    <div data-oposicion={oposicion.slug} className="flex min-h-[calc(100vh-4rem)] flex-col">
      <header className="banda-marina">
        <div className="container mx-auto max-w-6xl px-4 pt-5 pb-7 sm:pb-9">
          <Link
            href={`/${oposicion.slug}/`}
            className="inline-flex items-center gap-1.5 rounded text-sm text-white/85 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-ambar/70"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Volver al temario
          </Link>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-[0.18em] text-melocoton uppercase">{corto} · Primer ejercicio</p>
              <h1 className="titulo-fuego mt-2 text-[2.5rem] sm:text-[3rem]">Tests</h1>
              <p className="mt-3 max-w-2xl text-melocoton">
                Practica como en el examen: cuatro opciones, una correcta. Cada error resta un tercio de acierto.
              </p>
            </div>
            <div className="flex items-center gap-4">
              {aprobados !== null && conTest.length > 0 && (
                <p className="font-heading leading-tight">
                  <span className="block text-2xl font-black text-ambar">
                    {aprobados}/{conTest.length}
                  </span>
                  <span className="text-sm text-white/85">temas con un 5 o más</span>
                </p>
              )}
              <Emblema className="hidden h-20 w-[4.5rem] md:block" />
            </div>
          </div>
        </div>
      </header>
      <div className="franja-peligro" aria-hidden="true" />

      <div className="container mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        {temarioState.status === 'loading' && (
          <div className="space-y-3" aria-busy="true">
            <span className="sr-only" role="status">
              Cargando los tests…
            </span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
            ))}
          </div>
        )}

        {temarioState.status === 'error' && (
          <Aviso
            titulo="No se han podido cargar los tests"
            role="alert"
            className="py-8"
            acciones={
              <button type="button" className={ACCION_PRINCIPAL} onClick={() => setReload((n) => n + 1)}>
                Reintentar
              </button>
            }
          >
            <p>{temarioState.message}</p>
          </Aviso>
        )}

        {proximamente && (
          <section aria-labelledby="titulo-proximamente" className="rounded-xl border border-dashed border-input px-5 py-8 text-center">
            <h2 id="titulo-proximamente" className="font-heading text-2xl font-extrabold text-titulo">
              Próximamente
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-muted-foreground">
              Los tests de {oposicion.nombre} aparecerán aquí en cuanto estén listos sus temas.
            </p>
          </section>
        )}

        {temario && !proximamente && (
          <>
            {session.status === 'signed-out' && (
              <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ambar bg-card px-5 py-4">
                <p className="text-[0.9375rem]">Inicia sesión para hacer los tests y guardar tus notas.</p>
                <Link href={`/login/?next=${encodeURIComponent(`/${oposicion.slug}/tests/`)}`} className={ACCION_PRINCIPAL}>
                  Iniciar sesión
                </Link>
              </div>
            )}
            {userId && <TestsAMedias userId={userId} oposicion={oposicion.slug} />}

            <Modos temario={temario} oposicion={oposicion.slug} />

            <section aria-labelledby="titulo-temas" id="temas" className="mt-14 scroll-mt-20">
              <h2 id="titulo-temas" className="mb-5 font-heading text-2xl font-extrabold text-titulo">
                Tests por tema
              </h2>
              {temario.bloques
                .filter((b) => b.temas.length > 0)
                .map((bloque) => (
                  <BloqueTemas key={bloque.id} bloque={bloque} oposicion={oposicion.slug} notas={notas} />
                ))}
            </section>

            {userId && (
              <Historial historial={historial} temario={temario} oposicion={oposicion.slug} />
            )}
          </>
        )}
      </div>

      <Pie izquierda={`${corto} · ${oposicion.organismo}`} derecha="Tests" />
    </div>
  )
}

// ── Tests a medias ────────────────────────────────────────────────────────────

function TestsAMedias({ userId, oposicion }: { userId: string; oposicion: string }) {
  // Solo se monta en el navegador con sesión: se lee una vez del almacenamiento local.
  const [enCurso] = useState(() => listarEnCurso(userId, oposicion))
  if (enCurso.length === 0) return null
  return (
    <section aria-labelledby="titulo-a-medias" className="mb-10 rounded-xl border-2 border-ambar bg-card p-5">
      <h2 id="titulo-a-medias" className="font-heading text-lg font-extrabold text-titulo">
        Tienes {enCurso.length === 1 ? 'un test' : `${enCurso.length} tests`} a medias
      </h2>
      <ul className="mt-3 divide-y divide-border">
        {enCurso.map((e) => {
          const respondidas = e.ids.filter((id) => e.respuestas[id]).length
          const href = hacerTestHref(
            oposicion,
            e.modo === 'tema'
              ? { modo: 'tema', tema: e.temaSlug ?? '' }
              : e.modo === 'bloque'
                ? { modo: 'bloque', bloque: e.bloqueSlug ?? '' }
                : e.modo === 'simulacro'
                  ? { modo: 'simulacro' }
                  : { modo: 'fallos', tema: e.temaSlug ?? undefined, bloque: e.bloqueSlug ?? undefined },
          )
          return (
            <li key={e.clave} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-heading font-bold text-foreground">{e.titulo}</p>
                <p className="text-sm text-muted-foreground">
                  {e.terminado ? 'Terminado, sin guardar' : `${respondidas} de ${e.ids.length} respondidas`}
                </p>
              </div>
              <Link href={href} className={ACCION_SECUNDARIA}>
                {e.terminado ? 'Guardar resultado' : 'Continuar'}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ── Modos ─────────────────────────────────────────────────────────────────────

function TarjetaModo({
  icono,
  titulo,
  children,
  destacada = false,
}: {
  icono: React.ReactNode
  titulo: string
  children: React.ReactNode
  destacada?: boolean
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col rounded-xl border p-5',
        destacada ? 'border-marino bg-marino text-white dark:border-ambar/40' : 'border-border bg-card',
      )}
    >
      <h3
        className={cn(
          'flex items-center gap-2 font-heading text-lg font-extrabold',
          destacada ? 'text-ambar' : 'text-titulo',
          '[&_svg]:size-5 [&_svg]:shrink-0',
        )}
      >
        {icono}
        {titulo}
      </h3>
      <div className="mt-2 flex flex-1 flex-col gap-4">{children}</div>
    </div>
  )
}

function Modos({ temario, oposicion }: { temario: Temario; oposicion: OposicionInfo['slug'] }) {
  const config = SIMULACROS[oposicion]
  const bloques = temario.bloques.filter((b) => b.temas.some(temaConTest))
  const [bloque, setBloque] = useState(bloques[0]?.slug ?? '')
  const [cantidad, setCantidad] = useState<number>(BLOQUE_CANTIDAD_POR_DEFECTO)
  const elegido = bloques.find((b) => b.slug === bloque) ?? bloques[0]
  const enBloque = elegido ? elegido.temas.filter(temaConTest).reduce((s, t) => s + t.num_preguntas, 0) : 0

  return (
    <section aria-labelledby="titulo-modos">
      <h2 id="titulo-modos" className="mb-5 font-heading text-2xl font-extrabold text-titulo">
        Elige cómo practicar
      </h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {config && (
          <TarjetaModo icono={<Timer aria-hidden="true" />} titulo="Simulacro" destacada>
            <p className="text-sm text-white/90">
              {totalSimulacro(config)} preguntas en {config.minutos} minutos, como el primer ejercicio. Corrección al final; hace
              falta un 5.
            </p>
            <Link
              href={hacerTestHref(oposicion, { modo: 'simulacro' })}
              className="mt-auto inline-flex h-10 items-center justify-center gap-1 self-start rounded-lg bg-ambar px-4 font-heading text-sm font-extrabold text-marino-profundo outline-none hover:bg-ambar/90 focus-visible:ring-4 focus-visible:ring-ambar/50"
            >
              Empezar el simulacro
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </TarjetaModo>
        )}

        {elegido && (
          <TarjetaModo icono={<Layers aria-hidden="true" />} titulo="Por bloque">
            <p className="text-sm text-muted-foreground">Preguntas al azar de todos los temas de un bloque.</p>
            <label className="grid gap-1 text-sm font-semibold">
              Bloque
              <select
                value={elegido.slug}
                onChange={(e) => setBloque(e.target.value)}
                className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2 font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                {bloques.map((b) => (
                  <option key={b.id} value={b.slug}>
                    {b.titulo}
                  </option>
                ))}
              </select>
            </label>
            <Segmentado
              etiqueta="Cuántas preguntas"
              valor={String(cantidad)}
              onCambio={(v) => setCantidad(Number(v))}
              opciones={BLOQUE_CANTIDADES.map((n) => ({ valor: String(n), etiqueta: n === 0 ? `Todas (${enBloque})` : String(n) }))}
            />
            <Link
              href={hacerTestHref(oposicion, { modo: 'bloque', bloque: elegido.slug, n: cantidad })}
              className={cn(ACCION_PRINCIPAL, 'mt-auto self-start')}
            >
              Empezar
            </Link>
          </TarjetaModo>
        )}

        <TarjetaModo icono={<RotateCcw aria-hidden="true" />} titulo="Repasar fallos">
          <p className="text-sm text-muted-foreground">
            Las preguntas que fallaste o dejaste en blanco la última vez que las respondiste.
          </p>
          <Link href={hacerTestHref(oposicion, { modo: 'fallos' })} className={cn(ACCION_PRINCIPAL, 'mt-auto self-start')}>
            Repasar
          </Link>
        </TarjetaModo>

        <TarjetaModo icono={<ListChecks aria-hidden="true" />} titulo="Por tema">
          <p className="text-sm text-muted-foreground">
            Todas las preguntas de un tema, al azar o en orden. Ideal justo después de estudiarlo.
          </p>
          <a href="#temas" className={cn(ACCION_SECUNDARIA, 'mt-auto self-start')}>
            Elegir tema
          </a>
        </TarjetaModo>
      </div>
    </section>
  )
}

// ── Temas por bloque ──────────────────────────────────────────────────────────

function BloqueTemas({
  bloque,
  oposicion,
  notas,
}: {
  bloque: BloqueConTemas
  oposicion: string
  notas: Map<number, NotaTema> | null
}) {
  const conTest = bloque.temas.filter(temaConTest)
  const preguntas = conTest.reduce((s, t) => s + t.num_preguntas, 0)
  const datos = [
    bloque.descripcion,
    conTest.length > 0 ? `${preguntas} preguntas` : 'Sin tests todavía',
  ].filter(Boolean)
  return (
    <section aria-labelledby={`tests-${bloque.slug}`} className="mb-10">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-r-[4px] border-l-[6px] border-acento bg-marino px-4 py-2.5">
        <h3 id={`tests-${bloque.slug}`} className="font-heading text-sm font-black tracking-[0.02em] text-white uppercase">
          {bloque.titulo}
        </h3>
        <p className="text-[0.8125rem] font-semibold text-ambar">{datos.join(' · ')}</p>
      </div>
      <ul className="mt-1 grid grid-cols-1 gap-x-12 lg:grid-cols-2">
        {bloque.temas.map((tema) => {
          const disponible = temaConTest(tema)
          const nota = notas?.get(tema.id) ?? null
          return (
            // En pantallas estrechas el botón baja debajo del título.
            <li key={tema.id} className="separador-trazo flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <InsigniaTema numero={tema.numero} apagada={!disponible} />
              <div className="min-w-0 flex-1 basis-40">
                <p className={cn('font-heading leading-snug font-extrabold break-words', disponible ? 'text-titulo' : 'text-muted-foreground')}>
                  {tema.titulo}
                </p>
                <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
                  {disponible ? `${tema.num_preguntas} preguntas` : 'Próximamente'}
                  {nota && (
                    <>
                      {' · '}
                      <span className={cn('font-semibold', esApto(nota.mejor) ? 'text-exito' : 'text-[var(--ojo-fg)]')}>
                        Mejor nota {formatoNota(nota.mejor)}
                      </span>
                    </>
                  )}
                </p>
              </div>
              {disponible && (
                <Link
                  href={hacerTestHref(oposicion, { modo: 'tema', tema: tema.slug })}
                  className={cn(ACCION_SECUNDARIA, 'ml-auto h-9 shrink-0 px-3')}
                  aria-label={`Hacer el test del tema ${tema.numero}: ${tema.titulo}`}
                >
                  Hacer el test
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ── Historial ─────────────────────────────────────────────────────────────────

function Historial({
  historial,
  temario,
  oposicion,
}: {
  historial: HistorialState | null
  temario: Temario
  oposicion: string
}) {
  return (
    <section aria-labelledby="titulo-historial" className="mt-14">
      <h2 id="titulo-historial" className="mb-5 font-heading text-2xl font-extrabold text-titulo">
        Historial
      </h2>
      {(!historial || historial.status === 'loading') && (
        <div className="h-24 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
      )}
      {historial?.status === 'error' && (
        <p className="text-muted-foreground" role="status">
          No se ha podido cargar el historial: {historial.message}
        </p>
      )}
      {historial?.status === 'ready' && historial.intentos.length === 0 && (
        <p className="text-muted-foreground" role="status">
          Aún no has hecho ningún test. Cuando termines uno, aparecerá aquí con su nota.
        </p>
      )}
      {historial?.status === 'ready' && historial.intentos.length > 0 && (
        <ol className="divide-y divide-border rounded-xl border border-border bg-card">
          {historial.intentos.map((intento) => {
            const fecha = new Date(intento.created_at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
            const apto = esApto(intento.nota)
            return (
              <li key={intento.id}>
                <Link
                  href={resultadoHref(oposicion, intento.id)}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 outline-none hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span
                    className={cn(
                      'w-16 shrink-0 font-heading text-2xl font-black tabular-nums',
                      apto ? 'text-exito' : 'text-[var(--ojo-fg)]',
                    )}
                  >
                    {formatoNota(intento.nota)}
                  </span>
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="block font-heading font-bold text-foreground">{tituloIntento(intento, temario, oposicion)}</span>
                    <span className="block text-[0.8125rem] text-muted-foreground">
                      {MODO_LABEL[intento.modo]} · {fecha}
                    </span>
                  </span>
                  <span className="text-[0.8125rem] text-muted-foreground tabular-nums">
                    {intento.aciertos} A · {intento.errores} E · {intento.blancos} B · {formatoDuracion(intento.duracion_s)}
                    {intento.modo === 'simulacro' && (
                      <strong className={cn('ml-2 uppercase', apto ? 'text-exito' : 'text-[var(--ojo-fg)]')}>
                        {apto ? 'Apto' : 'No apto'}
                      </strong>
                    )}
                  </span>
                  <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
