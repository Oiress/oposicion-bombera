'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ListChecks } from 'lucide-react'
import { Aviso } from '@/components/aviso'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { Emblema } from '@/components/identidad/emblema'
import { Pie } from '@/components/identidad/pie'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { buttonVariants } from '@/components/ui/button'
import { useSession } from '@/lib/auth/session'
import { cn } from '@/lib/utils'
import { ESTADO_LABEL, ULTIMA_OPOSICION_KEY, type OposicionInfo } from '@/lib/oposiciones'
import { temaConTest, temaDisponible } from '@/lib/temario'
import { hacerTestHref, testsHref } from '@/lib/tests/rutas'
import { useMejoresNotas } from '@/lib/tests/use-notas'
import { contarAprendidos, useProgresos } from '@/lib/use-progresos'
import { useTemario } from '@/lib/use-temario'
import { EscaleraCasco } from './escalera-casco'
import { TemaFila, type EstadoTema } from './tema-fila'

/** Temario de una oposición: /<oposicion>/. */
export function TemarioPage({ oposicion }: { oposicion: OposicionInfo }) {
  const [reload, setReload] = useState(0)
  const temarioState = useTemario(oposicion.slug, reload)
  const session = useSession()
  const temario = temarioState.status === 'ready' ? temarioState.temario : null
  const userId = session.status === 'signed-in' ? (session.user?.id ?? null) : null
  const progresos = useProgresos(userId, temario)
  const notas = useMejoresNotas(userId, temario?.oposicion.id ?? null)
  const estado = temario?.oposicion.estado ?? oposicion.estado
  const { corto } = IDENTIDAD[oposicion.slug]
  const total = temario?.temas.length ?? 0
  const aprendidos = temario ? contarAprendidos(temario, progresos) : 0

  // Recuerda la oposición elegida (la pantalla de inicio la destaca).
  useEffect(() => {
    try {
      window.localStorage.setItem(ULTIMA_OPOSICION_KEY, JSON.stringify(oposicion.slug))
    } catch {
      // Sin localStorage no pasa nada: solo es una comodidad.
    }
  }, [oposicion.slug])

  if (temarioState.status === 'unconfigured') return <AvisoSinConexion />

  return (
    <div data-oposicion={oposicion.slug} className="flex min-h-[calc(100vh-4rem)] flex-col">
      <header className="banda-marina">
        <div className="container mx-auto max-w-6xl px-4 pt-5 pb-7 sm:pb-9">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded text-sm text-white/85 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-ambar/70"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Cambiar de oposición
          </Link>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-[0.18em] text-melocoton uppercase">
                {corto} · {ESTADO_LABEL[estado]}
              </p>
              <h1 className="titulo-fuego mt-2 text-[2.5rem] sm:text-[3rem]">Temario</h1>
              <p className="mt-3 max-w-2xl text-melocoton">{oposicion.organismo}</p>
            </div>
            <div className="flex items-center gap-4">
              {temario && total > 0 && (
                <>
                  {progresos && (
                    <p className="font-heading leading-tight">
                      <span className="block text-2xl font-black text-ambar">
                        {aprendidos}/{total}
                      </span>
                      <span className="text-sm text-white/85">llamas</span>
                      <span className="sr-only"> (temas aprendidos)</span>
                    </p>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <EscaleraCasco
                      temario={temario}
                      progresos={progresos}
                      conSesion={!!userId}
                      oposicion={oposicion.slug}
                    />
                    <Link
                      href={testsHref(oposicion.slug)}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border-2 border-ambar px-3.5 font-heading text-sm font-black tracking-[0.02em] text-ambar uppercase outline-none hover:bg-ambar hover:text-marino-profundo focus-visible:ring-4 focus-visible:ring-ambar/50"
                    >
                      <ListChecks className="size-4" aria-hidden="true" />
                      Tests
                    </Link>
                  </div>
                </>
              )}
              <Emblema className="hidden h-20 w-[4.5rem] md:block" />
            </div>
          </div>
        </div>
      </header>
      <div className="franja-peligro" aria-hidden="true" />

      <div className="container mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        {estado === 'en_preparacion' && (
          <p
            role="note"
            className="mb-8 rounded-md border border-dashed border-input px-4 py-3 text-sm text-muted-foreground"
          >
            Esta oposición está en preparación: los temas irán apareciendo a medida que estén listos.
          </p>
        )}

        {temarioState.status === 'loading' && (
          <div className="space-y-3" aria-busy="true">
            <span className="sr-only" role="status">
              Cargando el temario…
            </span>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
            ))}
          </div>
        )}

        {temarioState.status === 'error' && (
          <Aviso
            titulo="No se ha podido cargar el temario"
            role="alert"
            className="py-8"
            acciones={
              <button
                type="button"
                className={buttonVariants()}
                onClick={() => setReload((n) => n + 1)}
              >
                Reintentar
              </button>
            }
          >
            <p>{temarioState.message}</p>
          </Aviso>
        )}

        {(temarioState.status === 'missing' || (temario && temario.temas.length === 0)) && (
          <p className="text-muted-foreground" role="status">
            El temario de esta oposición todavía no está publicado.
          </p>
        )}

        {temario &&
          temario.bloques
            .filter((bloque) => bloque.temas.length > 0)
            .map((bloque) => {
              const hechos = progresos ? bloque.temas.filter((t) => progresos.get(t.id)?.aprendido).length : null
              const datos = [
                bloque.descripcion,
                `${bloque.temas.length} ${bloque.temas.length === 1 ? 'tema' : 'temas'}`,
                hechos !== null && hechos > 0 ? `${hechos} ${hechos === 1 ? 'aprendido' : 'aprendidos'}` : null,
              ].filter(Boolean)
              return (
                <section key={bloque.id} aria-labelledby={`bloque-${bloque.slug}`} className="mb-12">
                  <div
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-r-[4px] border-l-[6px] border-acento bg-marino px-4 py-2.5',
                    )}
                  >
                    <h2
                      id={`bloque-${bloque.slug}`}
                      className="font-heading text-sm font-black tracking-[0.02em] text-white uppercase"
                    >
                      {bloque.titulo}
                    </h2>
                    <p className="text-[0.8125rem] font-semibold text-ambar">{datos.join(' · ')}</p>
                  </div>
                  <ul className="mt-1 grid gap-x-12 lg:grid-cols-2">
                    {bloque.temas.map((tema) => {
                      const progreso = progresos?.get(tema.id) ?? null
                      const estadoTema: EstadoTema = !temaDisponible(tema)
                        ? 'en_preparacion'
                        : progreso?.aprendido
                          ? 'aprendido'
                          : 'disponible'
                      return (
                        <TemaFila
                          key={tema.id}
                          oposicion={oposicion.slug}
                          tema={tema}
                          estado={estadoTema}
                          progreso={progreso ? Math.round(progreso.scroll_percent) : null}
                          test={
                            temaConTest(tema)
                              ? {
                                  href: hacerTestHref(oposicion.slug, { modo: 'tema', tema: tema.slug }),
                                  preguntas: tema.num_preguntas,
                                  mejor: notas?.get(tema.id)?.mejor ?? null,
                                }
                              : null
                          }
                        />
                      )
                    })}
                  </ul>
                </section>
              )
            })}
      </div>

      <Pie izquierda={`${corto} · ${oposicion.organismo}`} derecha="Temario de estudio" />
    </div>
  )
}
