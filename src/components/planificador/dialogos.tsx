'use client'

import { useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { tituloDeElemento } from '@/lib/planificador/catalogo'
import {
  esFechaValida,
  inicioSemana,
  sumarDias,
  textoCorto,
  textoLargo,
} from '@/lib/planificador/fechas'
import { LIMITES_PLAN, type FechaISO, type PlanEstudio } from '@/lib/planificador/tipos'
import { usePlanificador } from './contexto'
import { FormularioElemento } from './formulario-elemento'

export type Dialogo = { tipo: 'mover' | 'editar'; id: string } | null

/** Los diálogos «Mover a…» y «Editar» del planificador. */
export function DialogosPlan({ dialogo, onCerrar }: { dialogo: Dialogo; onCerrar: () => void }) {
  const { plan } = usePlanificador()
  const elemento = dialogo ? plan.elementos.find((e) => e.id === dialogo.id) : undefined
  const abierto = !!dialogo && !!elemento
  // Al cerrar, el foco va al día del elemento (el botón que abrió el diálogo
  // puede haber desaparecido, p. ej. al moverlo a otro día).
  const diaFocoRef = useRef<string | null>(null)
  return (
    <Dialog open={abierto} onOpenChange={(open) => !open && onCerrar()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        finalFocus={() => (diaFocoRef.current && document.getElementById(`dia-${diaFocoRef.current}`)) || true}
      >
        {dialogo?.tipo === 'mover' && elemento && (
          <MoverA key={elemento.id} elemento={elemento} onCerrar={onCerrar} diaFocoRef={diaFocoRef} />
        )}
        {dialogo?.tipo === 'editar' && elemento && (
          <Editar key={elemento.id} elemento={elemento} onCerrar={onCerrar} diaFocoRef={diaFocoRef} />
        )}
      </DialogContent>
    </Dialog>
  )
}

/** «Mover a…»: la alternativa al arrastre, para teclado y pantallas táctiles. */
type PropsDialogo = { elemento: PlanEstudio; onCerrar: () => void; diaFocoRef: React.RefObject<string | null> }

function MoverA({ elemento, onCerrar, diaFocoRef }: PropsDialogo) {
  const { plan, catalogo, hoy, anunciar, seleccionar } = usePlanificador()
  const id = useId()
  const [fecha, setFecha] = useState<FechaISO>(elemento.fecha)
  const [error, setError] = useState<string | null>(null)
  const titulo = tituloDeElemento(elemento, catalogo)

  const atajos: Array<[string, FechaISO]> = [
    ['Hoy', hoy],
    ['Mañana', sumarDias(hoy, 1)],
    ['Un día después', sumarDias(elemento.fecha, 1)],
    ['Una semana después', sumarDias(elemento.fecha, 7)],
    ['El lunes que viene', sumarDias(inicioSemana(hoy), 7)],
  ]

  function mover(destino: FechaISO) {
    if (!esFechaValida(destino) || destino < LIMITES_PLAN.fechaMin || destino > LIMITES_PLAN.fechaMax) {
      setError('Elige una fecha entre 2020 y 2100.')
      return
    }
    diaFocoRef.current = destino === elemento.fecha ? null : destino
    onCerrar()
    if (destino === elemento.fecha) return
    seleccionar(destino)
    void plan.mover(elemento.id, destino).then((ok) => {
      if (ok) anunciar(`Movido al ${textoLargo(destino)}: ${titulo}.`)
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg font-extrabold">Mover a…</DialogTitle>
        <DialogDescription>
          «{titulo}», ahora el {textoLargo(elemento.fecha)}.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          mover(fecha)
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-fecha`}>Nuevo día</Label>
          <Input
            id={`${id}-fecha`}
            type="date"
            value={fecha}
            min={LIMITES_PLAN.fechaMin}
            max={LIMITES_PLAN.fechaMax}
            required
            onChange={(e) => {
              setFecha(e.target.value)
              setError(null)
            }}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            className="h-9"
          />
          {esFechaValida(fecha) && <p className="text-xs text-muted-foreground">{textoLargo(fecha)}</p>}
          {error && (
            <p id={`${id}-error`} role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">Atajos</legend>
          <div className="flex flex-wrap gap-1.5">
            {atajos.map(([etiqueta, destino]) => (
              <Button
                key={etiqueta}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => mover(destino)}
                aria-label={`${etiqueta}: ${textoLargo(destino)}`}
              >
                {etiqueta}
                <span className="text-muted-foreground" aria-hidden="true">
                  {textoCorto(destino)}
                </span>
              </Button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="bg-acento text-acento-foreground hover:bg-acento/90">
            Mover
          </Button>
          <Button type="button" variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
        </div>
      </form>
    </>
  )
}

function Editar({ elemento, onCerrar, diaFocoRef }: PropsDialogo) {
  const { plan, anunciar } = usePlanificador()
  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg font-extrabold">Editar</DialogTitle>
        <DialogDescription>{textoLargo(elemento.fecha)}</DialogDescription>
      </DialogHeader>
      <FormularioElemento
        modo="editar"
        inicial={{ tema_id: elemento.tema_id, texto: elemento.texto, nota: elemento.nota }}
        onCancelar={onCerrar}
        onGuardar={(datos) => {
          diaFocoRef.current = null
          onCerrar()
          void plan.cambiar(elemento.id, datos, 'guardar los cambios').then((ok) => {
            if (ok) anunciar('Cambios guardados.')
          })
        }}
      />
    </>
  )
}
