'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, CircleSlash, Clock, X } from 'lucide-react'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { esApto, formatoDuracion, formatoNota, formatoNumero, PENALIZACION, veredicto, type Recuento } from '@/lib/tests/nota'
import { testsHref } from '@/lib/tests/rutas'
import { MODO_LABEL, type Letra, type ModoTest, type PreguntaTest } from '@/lib/tests/tipos'
import type { OposicionSlug } from '@/lib/oposiciones'
import type { TemaResumen } from '@/lib/temario'
import { cn } from '@/lib/utils'
import { ACCION_SECUNDARIA } from './estilos'
import { PreguntaTestCard } from './pregunta-test'


export type EstadoGuardado =
  | { status: 'guardando' }
  | { status: 'guardado' }
  | { status: 'error'; message: string }

interface ResultadoProps {
  oposicion: OposicionSlug
  titulo: string
  modo: ModoTest
  recuento: Recuento
  duracionS: number | null
  /** Fecha del intento (en la revisión desde el historial). */
  fecha?: string | null
  preguntas: PreguntaTest[]
  respuestas: Record<string, Letra | null>
  temaDe: Map<string, TemaResumen>
  guardado?: EstadoGuardado
  onReintentarGuardar?: () => void
  /** Botones: repetir, repasar fallos, ir al tema… */
  acciones?: ReactNode
  /** Aviso sobre preguntas que ya no están (el test se ha actualizado). */
  nota?: ReactNode
}

/** Pantalla de resultado: nota, fórmula de las netas, A/E/B, tiempo y revisión. */
export function ResultadoTest({
  oposicion,
  titulo,
  modo,
  recuento,
  duracionS,
  fecha,
  preguntas,
  respuestas,
  temaDe,
  guardado,
  onReintentarGuardar,
  acciones,
  nota,
}: ResultadoProps) {
  const [soloFallos, setSoloFallos] = useState(false)
  const { total, aciertos, errores, blancos, netas } = recuento
  const simulacro = modo === 'simulacro'
  const apto = esApto(recuento.nota)
  const fallos = preguntas.filter((p) => veredicto(p, respuestas[p.id]) !== 'acierto')
  const visibles = soloFallos ? fallos : preguntas
  const conTema = modo !== 'tema'

  const netasTexto = formatoNumero(netas)
  const notaTexto = formatoNota(recuento.nota)
  const base = netas < 0 ? `máx(0; ${netasTexto})` : netasTexto
  const formulaNota = total === 100 ? `${base} / 10` : `${base} / ${total} × 10`

  return (
    <div data-oposicion={oposicion} className="flex min-h-[calc(100vh-4rem)] flex-col">
      <header className="banda-marina">
        <div className="container mx-auto max-w-4xl px-4 pt-4 pb-7 sm:pt-5">
          <Link
            href={testsHref(oposicion)}
            className="inline-flex items-center gap-1.5 rounded text-sm text-white/85 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-ambar/70"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Volver a Tests
          </Link>
          <p className="mt-4 text-xs font-medium tracking-[0.18em] text-melocoton uppercase">
            {IDENTIDAD[oposicion].corto} · {MODO_LABEL[modo]}
            {fecha && ` · ${fecha}`}
          </p>
          <h1 className="mt-2 font-heading text-[1.625rem] leading-[1.15] font-extrabold text-white sm:text-[2rem]">{titulo}</h1>

          <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4">
            <p className="font-heading leading-none">
              <span className="sr-only">Nota: </span>
              <span className="text-[3.5rem] font-black text-ambar tabular-nums sm:text-[4.25rem]">{notaTexto}</span>
              <span className="ml-1 text-xl font-bold text-white/80">/ 10</span>
            </p>
            {simulacro && (
              <p
                className={cn(
                  'mb-2 inline-flex items-center gap-2 rounded-md px-3 py-1.5 font-heading text-lg font-black tracking-[0.04em] uppercase',
                  apto ? 'bg-exito-suave text-exito' : 'bg-[var(--ojo)] text-[var(--ojo-fg)]',
                )}
              >
                {apto ? <Check className="size-5" aria-hidden="true" /> : <X className="size-5" aria-hidden="true" />}
                {apto ? 'Apto' : 'No apto'}
              </p>
            )}
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Dato icono={<Check aria-hidden="true" />} etiqueta="Aciertos" valor={aciertos} />
            <Dato icono={<X aria-hidden="true" />} etiqueta="Errores" valor={errores} />
            <Dato icono={<CircleSlash aria-hidden="true" />} etiqueta="En blanco" valor={blancos} />
            <Dato icono={<Clock aria-hidden="true" />} etiqueta="Tiempo" valor={formatoDuracion(duracionS)} />
          </dl>
        </div>
      </header>
      <div className="franja-peligro" aria-hidden="true" />

      <div className="container mx-auto w-full max-w-4xl flex-1 px-3 py-6 sm:px-4 sm:py-8">
        <section aria-label="Cómo se calcula la nota" className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 className="font-heading text-sm font-black tracking-[0.04em] text-titulo uppercase">Cómo sale la nota</h2>
          <div className="mt-3 space-y-1.5 font-heading text-[0.9375rem] tabular-nums sm:text-base">
            <p>
              <span className="font-extrabold">Netas</span> = A − E/{PENALIZACION} = {aciertos} − {errores}/{PENALIZACION} ={' '}
              <strong className="font-black text-titulo">{netasTexto}</strong>
            </p>
            <p>
              <span className="font-extrabold">Nota</span> = {formulaNota} ={' '}
              <strong className="font-black text-titulo">{notaTexto}</strong>
            </p>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            {total} {total === 1 ? 'pregunta' : 'preguntas'}. Cada error resta un tercio de acierto; las preguntas en blanco no
            restan.{simulacro && ' Para aprobar hace falta un 5.'}
          </p>
          {nota && <div className="mt-3 text-sm text-muted-foreground">{nota}</div>}
          {guardado && (
            <div className="mt-3 text-sm" role="status">
              {guardado.status === 'guardando' && <p className="text-muted-foreground">Guardando en tu historial…</p>}
              {guardado.status === 'guardado' && <p className="font-semibold text-exito">Guardado en tu historial.</p>}
              {guardado.status === 'error' && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-[var(--ojo-fg)]">No se ha podido guardar: {guardado.message}</p>
                  {onReintentarGuardar && (
                    <button type="button" className={cn(ACCION_SECUNDARIA, 'h-8')} onClick={onReintentarGuardar}>
                      Reintentar
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {acciones && <div className="mt-5 flex flex-wrap gap-3">{acciones}</div>}

        <section aria-labelledby="titulo-revision" className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-r-[4px] border-l-[6px] border-acento bg-marino px-4 py-2.5">
            <h2 id="titulo-revision" className="font-heading text-sm font-black tracking-[0.02em] text-white uppercase">
              Revisión
            </h2>
            <label className="flex cursor-pointer items-center gap-2 text-[0.8125rem] font-semibold text-ambar">
              <input
                type="checkbox"
                className="size-4 accent-[var(--ambar)]"
                checked={soloFallos}
                onChange={(e) => setSoloFallos(e.target.checked)}
              />
              Solo fallos y en blanco ({fallos.length})
            </label>
          </div>
          {visibles.length === 0 ? (
            <p className="mt-6 text-muted-foreground" role="status">
              {soloFallos ? '¡Ni un fallo! Todas acertadas.' : 'No hay preguntas que revisar.'}
            </p>
          ) : (
            <ol className="mt-5 space-y-5">
              {visibles.map((p) => {
                const i = preguntas.indexOf(p)
                const tema = temaDe.get(p.id)
                return (
                  <li key={p.id}>
                    <PreguntaTestCard
                      pregunta={p}
                      numero={i + 1}
                      total={preguntas.length}
                      tituloId={`revision-${i + 1}`}
                      tema={conTema && tema ? `Tema ${tema.numero} · ${tema.titulo}` : undefined}
                      elegida={respuestas[p.id] ?? null}
                      corregida
                      editable={false}
                    />
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}

function Dato({ icono, etiqueta, valor }: { icono: ReactNode; etiqueta: string; valor: ReactNode }) {
  return (
    <div className="rounded-lg bg-white/10 px-3 py-2">
      <dt className="flex items-center gap-1.5 text-xs text-white/80 [&_svg]:size-3.5">
        {icono}
        {etiqueta}
      </dt>
      <dd className="font-heading text-xl font-black text-white tabular-nums">{valor}</dd>
    </div>
  )
}
