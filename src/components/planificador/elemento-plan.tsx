'use client'

import Link from 'next/link'
import { CalendarArrowUp, Check, NotebookPen, Pencil, Trash2 } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { CLASE_LABEL } from '@/lib/planificador/clasificacion'
import { claseDeElemento, tituloDeElemento } from '@/lib/planificador/catalogo'
import { esProvisional } from '@/lib/planificador/use-plan'
import type { PlanEstudio } from '@/lib/planificador/tipos'
import { temaHref } from '@/lib/oposiciones'
import { cn } from '@/lib/utils'
import { useArrastrable, usePlanificador } from './contexto'

/** Insignia «T3» (tema) o icono de nota (texto libre), en el color de la clase. */
export function InsigniaElemento({ elemento, className }: { elemento: PlanEstudio; className?: string }) {
  const { catalogo } = usePlanificador()
  const tema = elemento.tema_id !== null ? catalogo.temas.get(elemento.tema_id) : undefined
  return (
    <span
      className={cn('plan-insignia inline-flex shrink-0 items-center justify-center px-1 text-[0.6875rem]', className)}
      aria-hidden="true"
    >
      {tema ? `T${tema.numero}` : <NotebookPen className="size-3" />}
    </span>
  )
}

/**
 * Elemento en una celda de la rejilla (mes o semana): compacto y, con ratón,
 * arrastrable. No recibe el foco: se maneja desde el panel del día.
 */
export function ChipPlan({ elemento, ampliado = false }: { elemento: PlanEstudio; ampliado?: boolean }) {
  const ctx = usePlanificador()
  const clase = claseDeElemento(elemento, ctx.catalogo)
  const provisional = esProvisional(elemento.id)
  const arrastre = useArrastrable(elemento.id, provisional)
  return (
    <li
      {...arrastre}
      data-clase={clase}
      data-hecho={elemento.hecho}
      data-pendiente={provisional || !!ctx.plan.pendientes[elemento.id]}
      className={cn(
        'plan-elemento flex min-w-0 items-start gap-1 rounded-r-[4px] py-0.5 pr-1 pl-1 text-[0.75rem] leading-tight',
        arrastre.draggable && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <InsigniaElemento elemento={elemento} className="mt-px h-4 min-w-6" />
      {elemento.hecho && <Check className="mt-px size-3.5 shrink-0 text-exito" aria-hidden="true" />}
      <span className={cn('plan-titulo min-w-0', ampliado ? 'line-clamp-4 hyphens-auto' : 'truncate')}>
        {tituloDeElemento(elemento, ctx.catalogo)}
      </span>
      <span className="sr-only">
        {' '}
        ({CLASE_LABEL[clase].toLowerCase()}
        {elemento.hecho ? ', hecho' : ''})
      </span>
    </li>
  )
}

const ICONO = cn(
  buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
  'text-muted-foreground hover:text-foreground disabled:opacity-40',
)

/**
 * Elemento completo (panel del día y agenda): casilla «hecho», enlace al tema,
 * nota y botones «Mover a…», «Editar» y «Borrar».
 */
export function ElementoPlan({ elemento }: { elemento: PlanEstudio }) {
  const ctx = usePlanificador()
  const { catalogo, oposicion, plan } = ctx
  const clase = claseDeElemento(elemento, catalogo)
  const tema = elemento.tema_id !== null ? catalogo.temas.get(elemento.tema_id) : undefined
  const titulo = tituloDeElemento(elemento, catalogo)
  const provisional = esProvisional(elemento.id)
  const arrastre = useArrastrable(elemento.id, provisional)
  const nombre = tema ? `tema ${tema.numero}, ${tema.titulo}` : titulo

  return (
    <li
      {...arrastre}
      data-clase={clase}
      data-hecho={elemento.hecho}
      data-pendiente={provisional || !!plan.pendientes[elemento.id]}
      className="plan-elemento grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 rounded-r-md py-2 pr-1.5 pl-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
    >
      <input
        type="checkbox"
        checked={elemento.hecho}
        disabled={provisional}
        onChange={() => {
          void plan.alternarHecho(elemento.id).then((ok) => {
            if (ok) ctx.anunciar(elemento.hecho ? `Desmarcado: ${nombre}.` : `Hecho: ${nombre}.`)
          })
        }}
        aria-label={`Hecho: ${nombre}`}
        className="mt-1 size-4.5 shrink-0 cursor-pointer accent-[var(--plan-c)] disabled:cursor-default"
      />
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <InsigniaElemento elemento={elemento} className="h-5 min-w-7 text-[0.75rem]" />
          {tema ? (
            <Link
              href={temaHref(oposicion, tema.slug)}
              className="plan-titulo min-w-0 font-heading text-[0.9375rem] leading-snug font-bold break-words underline-offset-2 outline-none hover:underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              {tema.titulo}
            </Link>
          ) : (
            <span className="plan-titulo min-w-0 font-heading text-[0.9375rem] leading-snug font-bold break-words">
              {titulo}
            </span>
          )}
          {elemento.hecho && (
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-exito">
              <Check className="size-3.5" aria-hidden="true" />
              Hecho
            </span>
          )}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {tema ? `${CLASE_LABEL[clase]} · ${tema.bloqueTitulo}` : CLASE_LABEL[clase]}
          {provisional && ' · Guardando…'}
        </p>
        {elemento.nota && <p className="mt-1 text-sm break-words whitespace-pre-line">{elemento.nota}</p>}
      </div>
      {/* En móvil, los botones van debajo para dejar sitio al título. */}
      <div className="col-start-2 -ml-2 flex flex-wrap sm:col-start-3 sm:row-start-1 sm:ml-0 sm:justify-end">
        <button
          type="button"
          className={ICONO}
          disabled={provisional}
          onClick={() => ctx.abrirMover(elemento.id)}
          aria-label={`Mover a otro día: ${nombre}`}
          title="Mover a…"
        >
          <CalendarArrowUp aria-hidden="true" />
        </button>
        <button
          type="button"
          className={ICONO}
          disabled={provisional}
          onClick={() => ctx.abrirEditar(elemento.id)}
          aria-label={`Editar: ${nombre}`}
          title="Editar"
        >
          <Pencil aria-hidden="true" />
        </button>
        <button
          type="button"
          className={cn(ICONO, 'hover:text-destructive')}
          disabled={provisional}
          onClick={() => {
            void plan.borrar(elemento.id).then((ok) => {
              if (ok) ctx.anunciar(`Borrado: ${nombre}.`)
            })
          }}
          aria-label={`Borrar: ${nombre}`}
          title="Borrar"
        >
          <Trash2 aria-hidden="true" />
        </button>
      </div>
    </li>
  )
}
