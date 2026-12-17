'use client'

import { useEffect, useRef } from 'react'
import { claseDeElemento } from '@/lib/planificador/catalogo'
import {
  DIAS_SEMANA,
  DIAS_SEMANA_CORTOS,
  DIAS_SEMANA_INICIAL,
  finSemana,
  inicioSemana,
  partes,
  sumarDias,
  sumarMeses,
  textoLargo,
} from '@/lib/planificador/fechas'
import type { FechaISO } from '@/lib/planificador/tipos'
import { cn } from '@/lib/utils'
import { usePlanificador, useSoltar } from './contexto'
import { ChipPlan } from './elemento-plan'

/**
 * Rejilla del calendario (ARIA grid): una fila de cabecera con los días de la
 * semana y una fila por semana. Un solo día recibe el foco (tabindex 0, el
 * elegido) y se mueve con el teclado:
 * - flechas: día anterior/siguiente y misma fecha de la semana anterior/siguiente;
 * - Inicio/Fin: lunes/domingo de la semana;
 * - RePág/AvPág: mes anterior/siguiente (con Mayús, año);
 * - Intro o espacio: ir a los elementos del día (panel).
 * La selección sigue al foco: el panel muestra el día enfocado.
 */
export function Rejilla({
  semanas,
  mesVisible,
  variante,
  etiqueta,
  onIrAlPanel,
}: {
  semanas: FechaISO[][]
  /** 'AAAA-MM' del mes que se está viendo (los días de otros meses se atenúan). */
  mesVisible: string | null
  variante: 'mes' | 'semana'
  etiqueta: string
  onIrAlPanel: () => void
}) {
  const { seleccionado, seleccionar } = usePlanificador()
  const rejilla = useRef<HTMLDivElement>(null)
  const enfocar = useRef(false)

  useEffect(() => {
    if (!enfocar.current) return
    enfocar.current = false
    rejilla.current?.querySelector<HTMLElement>(`[data-fecha="${seleccionado}"]`)?.focus()
  }, [seleccionado, semanas])

  function onKeyDown(e: React.KeyboardEvent, fecha: FechaISO) {
    let destino: FechaISO | null = null
    switch (e.key) {
      case 'ArrowRight':
        destino = sumarDias(fecha, 1)
        break
      case 'ArrowLeft':
        destino = sumarDias(fecha, -1)
        break
      case 'ArrowDown':
        destino = sumarDias(fecha, 7)
        break
      case 'ArrowUp':
        destino = sumarDias(fecha, -7)
        break
      case 'Home':
        destino = inicioSemana(fecha)
        break
      case 'End':
        destino = finSemana(fecha)
        break
      case 'PageDown':
        destino = sumarMeses(fecha, e.shiftKey ? 12 : 1)
        break
      case 'PageUp':
        destino = sumarMeses(fecha, e.shiftKey ? -12 : -1)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        onIrAlPanel()
        return
      default:
        return
    }
    e.preventDefault()
    enfocar.current = true
    seleccionar(destino)
  }

  return (
    <div
      ref={rejilla}
      role="grid"
      aria-label={etiqueta}
      aria-readonly="true"
      className="overflow-hidden rounded-lg border border-input/40 bg-card"
    >
      <div role="row" className="grid grid-cols-7 border-b border-input/40 bg-marino text-white">
        {DIAS_SEMANA.map((dia, i) => (
          <div
            key={dia}
            role="columnheader"
            aria-label={dia}
            className="px-1 py-1.5 text-center font-heading text-[0.75rem] font-black tracking-[0.04em] uppercase"
          >
            <span aria-hidden="true" className="sm:hidden">
              {DIAS_SEMANA_INICIAL[i]}
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              {DIAS_SEMANA_CORTOS[i]}
            </span>
          </div>
        ))}
      </div>
      {semanas.map((semana) => (
        <div
          key={semana[0]}
          role="row"
          className="grid grid-cols-7 border-b border-input/25 last:border-b-0"
        >
          {semana.map((fecha) => (
            <DiaRejilla
              key={fecha}
              fecha={fecha}
              fuera={mesVisible !== null && fecha.slice(0, 7) !== mesVisible}
              variante={variante}
              onKeyDown={(e) => onKeyDown(e, fecha)}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Elementos que caben en una celda del mes antes de «+N más». */
const MAX_CHIPS_MES = 3

function DiaRejilla({
  fecha,
  fuera,
  variante,
  onKeyDown,
}: {
  fecha: FechaISO
  fuera: boolean
  variante: 'mes' | 'semana'
  onKeyDown: (e: React.KeyboardEvent) => void
}) {
  const ctx = usePlanificador()
  const { plan, hoy, seleccionado, seleccionar, catalogo } = ctx
  const elementos = plan.porDia.get(fecha) ?? []
  const { encima, manejadores } = useSoltar(fecha)
  const esHoy = fecha === hoy
  const elegido = fecha === seleccionado
  const { dia } = partes(fecha)
  const visibles = variante === 'mes' ? elementos.slice(0, MAX_CHIPS_MES) : elementos
  const ocultos = elementos.length - visibles.length
  const hechos = elementos.filter((e) => e.hecho).length

  return (
    <div
      role="gridcell"
      tabIndex={elegido ? 0 : -1}
      aria-selected={elegido}
      aria-current={esHoy ? 'date' : undefined}
      data-fecha={fecha}
      data-soltar={encima}
      data-fuera={fuera}
      onClick={() => seleccionar(fecha)}
      onKeyDown={onKeyDown}
      {...manejadores}
      className={cn(
        'plan-dia group relative min-w-0 cursor-pointer border-r border-input/25 p-1 outline-none last:border-r-0 sm:p-1.5',
        'focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset',
        variante === 'mes' ? 'min-h-[3.25rem] sm:min-h-[6.5rem] lg:min-h-[7.5rem]' : 'min-h-[9rem] sm:min-h-[16rem]',
        fuera ? 'bg-muted/55' : 'hover:bg-accent/40',
        elegido && 'bg-accent/70 hover:bg-accent/70 dark:bg-accent/60',
      )}
    >
      {elegido && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-titulo" />
      )}
      <span className="sr-only">
        {textoLargo(fecha)}
        {esHoy ? ', hoy' : ''}
        {elementos.length === 0
          ? ', nada planificado'
          : `, ${elementos.length} ${elementos.length === 1 ? 'elemento' : 'elementos'}${hechos ? `, ${hechos} hechos` : ''}`}
      </span>
      <div className="flex items-center justify-between gap-1" aria-hidden="true">
        <span
          className={cn(
            'inline-flex size-6 items-center justify-center rounded-full font-heading text-[0.8125rem] font-extrabold tabular-nums',
            esHoy ? 'bg-titulo text-background' : fuera ? 'text-muted-foreground' : 'text-titulo',
          )}
        >
          {dia}
        </span>
        {esHoy && (
          <span className="hidden text-[0.6875rem] font-bold tracking-[0.06em] text-titulo uppercase sm:inline">
            Hoy
          </span>
        )}
      </div>

      {elementos.length > 0 && (
        <>
          {/* Móvil (mes): puntos de color. */}
          {variante === 'mes' && (
            <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden" aria-hidden="true">
              {elementos.slice(0, 6).map((e) => (
                <span
                  key={e.id}
                  data-clase={claseDeElemento(e, catalogo)}
                  className={cn('plan-punto size-2', e.hecho && 'opacity-45')}
                />
              ))}
              {elementos.length > 6 && <span className="text-[0.625rem] leading-none font-bold">+</span>}
            </div>
          )}
          <ul
            className={cn('mt-1 space-y-0.5', variante === 'mes' ? 'hidden sm:block' : 'block')}
            aria-label={`Elementos del ${textoLargo(fecha)}`}
          >
            {visibles.map((e) => (
              <ChipPlan key={e.id} elemento={e} ampliado={variante === 'semana'} />
            ))}
          </ul>
          {ocultos > 0 && (
            <p className="mt-0.5 hidden text-[0.6875rem] font-semibold text-muted-foreground sm:block">
              +{ocultos} más
            </p>
          )}
        </>
      )}
    </div>
  )
}
