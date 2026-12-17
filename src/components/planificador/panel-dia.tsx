'use client'

import { forwardRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { textoLargo } from '@/lib/planificador/fechas'
import type { FechaISO } from '@/lib/planificador/tipos'
import { cn } from '@/lib/utils'
import { usePlanificador, useSoltar } from './contexto'
import { ElementoPlan } from './elemento-plan'
import { FormularioElemento } from './formulario-elemento'

/**
 * Un día con sus elementos (casilla «hecho», mover, editar, borrar) y el
 * formulario para añadir. Es el panel del día elegido y cada día de la agenda.
 * También acepta elementos arrastrados.
 */
export const PanelDia = forwardRef<HTMLHeadingElement, {
  fecha: FechaISO
  variante: 'panel' | 'agenda'
  /** Abre el formulario al montar (p. ej. al pulsar «Añadir» en otra parte). */
  formularioInicial?: boolean
}>(function PanelDia({ fecha, variante, formularioInicial = false }, ref) {
  const { plan, hoy, seleccionar } = usePlanificador()
  const [formulario, setFormulario] = useState(formularioInicial)
  const { encima, manejadores } = useSoltar(fecha)
  const elementos = plan.porDia.get(fecha) ?? []
  const esHoy = fecha === hoy
  const idTitulo = `dia-${fecha}`
  const Titulo = variante === 'panel' ? 'h2' : 'h3'
  const hechos = elementos.filter((e) => e.hecho).length

  return (
    <section
      aria-labelledby={idTitulo}
      data-soltar={encima}
      {...manejadores}
      className={cn(
        'plan-dia rounded-lg border bg-card',
        variante === 'panel' ? 'border-input/40 p-4' : 'border-input/30 p-3',
        esHoy && variante === 'agenda' && 'border-titulo/60',
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Titulo
          id={idTitulo}
          ref={ref}
          tabIndex={-1}
          className={cn(
            'font-heading font-extrabold text-titulo outline-none first-letter:uppercase focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/60',
            variante === 'panel' ? 'text-lg leading-tight' : 'text-base',
          )}
        >
          {textoLargo(fecha)}
          {esHoy && (
            <span className="ml-2 inline-block rounded-[4px] bg-titulo px-1.5 py-0.5 align-middle text-[0.6875rem] font-black tracking-[0.06em] text-background uppercase">
              Hoy
            </span>
          )}
        </Titulo>
        {elementos.length > 0 && (
          <p className="text-xs font-semibold text-muted-foreground">
            Hechos: {hechos} de {elementos.length}
          </p>
        )}
      </div>

      {elementos.length > 0 ? (
        <ul className="mt-3 space-y-1.5" aria-label={`Planificado para el ${textoLargo(fecha)}`}>
          {elementos.map((e) => (
            <ElementoPlan key={e.id} elemento={e} />
          ))}
        </ul>
      ) : (
        <p className={cn('text-sm text-muted-foreground', variante === 'panel' ? 'mt-3' : 'mt-1')}>
          Nada planificado.
        </p>
      )}

      {formulario ? (
        <div className="mt-4 border-t border-dashed border-trazo pt-4">
          <FormularioElemento
            modo="anadir"
            textoBoton="Añadir a este día"
            onCancelar={() => setFormulario(false)}
            onGuardar={(datos) => {
              // El formulario ya anuncia «Añadido: …»; si falla, avisa el toast.
              void plan.anadir({ fecha, ...datos })
            }}
          />
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size={variante === 'panel' ? 'default' : 'sm'}
          className="mt-3"
          onClick={() => {
            seleccionar(fecha)
            setFormulario(true)
          }}
          aria-label={`Añadir al ${textoLargo(fecha)}`}
        >
          <Plus aria-hidden="true" />
          Añadir
        </Button>
      )}
    </section>
  )
})
