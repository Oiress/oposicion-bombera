'use client'

import { useMemo } from 'react'
import { coberturaPorBloque, resumenEntre, type Recuento } from '@/lib/planificador/catalogo'
import type { ClaseElemento } from '@/lib/planificador/clasificacion'
import { finMes, finSemana, inicioMes, inicioSemana, textoSemana, tituloMes } from '@/lib/planificador/fechas'
import type { FechaISO } from '@/lib/planificador/tipos'
import { usePlanificador } from './contexto'

const FILAS: Array<[ClaseElemento, string]> = [
  ['general', 'Temas generales'],
  ['especifico', 'Temas específicos'],
  ['libre', 'Texto libre'],
]

/**
 * Resumen de la semana del día elegido y del mes que se ve (planificados y
 * hechos por clase) y cobertura del temario por bloque (temas planificados al
 * menos una vez, en cualquier fecha).
 */
export function ResumenPlan({ mes }: { mes: FechaISO }) {
  const { plan, catalogo, seleccionado } = usePlanificador()
  const semana = useMemo(
    () => resumenEntre(plan.elementos, inicioSemana(seleccionado), finSemana(seleccionado), catalogo),
    [plan.elementos, seleccionado, catalogo],
  )
  const delMes = useMemo(
    () => resumenEntre(plan.elementos, inicioMes(mes), finMes(mes), catalogo),
    [plan.elementos, mes, catalogo],
  )
  const cobertura = useMemo(
    () => (plan.temasPlanificados ? coberturaPorBloque(catalogo, plan.temasPlanificados) : null),
    [catalogo, plan.temasPlanificados],
  )

  return (
    <section aria-labelledby="resumen-plan" className="mt-10">
      <h2
        id="resumen-plan"
        className="rounded-r-[4px] border-l-[6px] border-acento bg-marino px-4 py-2.5 font-heading text-sm font-black tracking-[0.02em] text-white uppercase"
      >
        Resumen
      </h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <TablaResumen titulo="Semana" subtitulo={textoSemana(seleccionado)} datos={semana} />
        <TablaResumen titulo="Mes" subtitulo={tituloMes(mes)} datos={delMes} />
        <div className="rounded-lg border border-input/40 bg-card p-4 md:col-span-2 xl:col-span-1">
          <h3 className="font-heading text-base font-extrabold text-titulo">Cobertura del temario</h3>
          <p className="text-xs text-muted-foreground">Temas planificados al menos una vez, por bloque</p>
          {cobertura === null ? (
            <p className="mt-3 text-sm text-muted-foreground" role="status">
              Calculando…
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {cobertura.map(({ bloque, planificados, total }) => (
                <li key={bloque.id} data-clase={bloque.clase}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="plan-punto size-2.5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0">{bloque.titulo}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {planificados}/{total}
                    </span>
                  </div>
                  <Barra valor={planificados} total={total} etiqueta={`${bloque.titulo}: ${planificados} de ${total} temas planificados`} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

function TablaResumen({
  titulo,
  subtitulo,
  datos,
}: {
  titulo: string
  subtitulo: string
  datos: Record<ClaseElemento, Recuento>
}) {
  return (
    <div className="rounded-lg border border-input/40 bg-card p-4">
      <h3 className="font-heading text-base font-extrabold text-titulo">{titulo}</h3>
      <p className="text-xs text-muted-foreground first-letter:uppercase">{subtitulo}</p>
      <table className="mt-3 w-full text-sm">
        <caption className="sr-only">
          {titulo} ({subtitulo}): planificados y hechos
        </caption>
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="pb-1 font-medium">
              <span className="sr-only">Clase</span>
            </th>
            <th scope="col" className="pb-1 pl-3 text-right font-medium">
              Planificados
            </th>
            <th scope="col" className="pb-1 pl-3 text-right font-medium">
              Hechos
            </th>
          </tr>
        </thead>
        <tbody>
          {FILAS.map(([clase, etiqueta]) => (
            <tr key={clase} data-clase={clase} className="border-t border-input/20">
              <th scope="row" className="py-1.5 text-left font-normal">
                <span className="flex items-center gap-1.5">
                  <span className="plan-punto size-2.5 shrink-0" aria-hidden="true" />
                  {etiqueta}
                </span>
              </th>
              <td className="py-1.5 text-right font-semibold tabular-nums">{datos[clase].planificados}</td>
              <td className="py-1.5 text-right tabular-nums">{datos[clase].hechos}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Barra({ valor, total, etiqueta }: { valor: number; total: number; etiqueta: string }) {
  const pct = total > 0 ? Math.round((valor / total) * 100) : 0
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={valor}
      aria-label={etiqueta}
      className="plan-barra mt-1 h-2 overflow-hidden rounded-full"
    >
      <span className="block h-full rounded-full" style={{ width: `${pct}%` }} />
    </div>
  )
}
