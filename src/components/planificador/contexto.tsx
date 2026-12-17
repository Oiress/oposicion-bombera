'use client'

import { createContext, useContext, useState } from 'react'
import type { CatalogoPlan } from '@/lib/planificador/catalogo'
import { textoLargo } from '@/lib/planificador/fechas'
import type { FechaISO } from '@/lib/planificador/tipos'
import type { PlanVista } from '@/lib/planificador/use-plan'
import type { OposicionSlug } from '@/lib/oposiciones'

/** Tipo MIME propio para arrastrar elementos del plan entre días. */
export const TIPO_ARRASTRE = 'application/x-plan-estudio'

export interface PlanificadorCtx {
  oposicion: OposicionSlug
  plan: PlanVista
  catalogo: CatalogoPlan
  hoy: FechaISO
  /** Día elegido (el del panel). */
  seleccionado: FechaISO
  seleccionar: (fecha: FechaISO) => void
  /** Elemento que se está arrastrando, para resaltar los días donde se puede soltar. */
  arrastrando: string | null
  setArrastrando: (id: string | null) => void
  /** Mensaje para lectores de pantalla (región aria-live). */
  anunciar: (texto: string) => void
  abrirMover: (id: string) => void
  abrirEditar: (id: string) => void
}

const Ctx = createContext<PlanificadorCtx | null>(null)

export const PlanificadorProvider = Ctx.Provider

export function usePlanificador(): PlanificadorCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('usePlanificador fuera de <PlanificadorProvider>')
  return ctx
}

/**
 * Destino de arrastre: un día (o un botón que lleva a otro día). Devuelve los
 * manejadores y si el elemento está ahora mismo encima.
 */
export function useSoltar(destino: FechaISO | ((id: string) => FechaISO | null)) {
  const { plan, arrastrando, setArrastrando, anunciar } = usePlanificador()
  // Entradas menos salidas (los hijos también disparan dragenter/dragleave),
  // por arrastre: si uno se cancela a medias, el siguiente empieza de cero.
  const [dentro, setDentro] = useState<{ arrastre: string | null; n: number }>({ arrastre: null, n: 0 })
  const acepta = (e: React.DragEvent) => e.dataTransfer.types.includes(TIPO_ARRASTRE)
  return {
    encima: arrastrando !== null && dentro.arrastre === arrastrando && dentro.n > 0,
    manejadores: {
      onDragEnter: (e: React.DragEvent) => {
        if (!acepta(e)) return
        setDentro((d) => ({ arrastre: arrastrando, n: d.arrastre === arrastrando ? d.n + 1 : 1 }))
      },
      onDragLeave: (e: React.DragEvent) => {
        if (acepta(e)) setDentro((d) => ({ ...d, n: Math.max(0, d.n - 1) }))
      },
      onDragOver: (e: React.DragEvent) => {
        if (!acepta(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      },
      onDrop: (e: React.DragEvent) => {
        setDentro({ arrastre: null, n: 0 })
        const id = e.dataTransfer.getData(TIPO_ARRASTRE)
        if (!id) return
        e.preventDefault()
        setArrastrando(null)
        const fecha = typeof destino === 'function' ? destino(id) : destino
        if (!fecha) return
        void plan.mover(id, fecha).then((ok) => {
          if (ok) anunciar(`Elemento movido al ${textoLargo(fecha)}.`)
        })
      },
    },
  }
}

/** Props para que un elemento se pueda arrastrar (solo con ratón; con teclado, «Mover a…»). */
export function useArrastrable(id: string, deshabilitado: boolean) {
  const { setArrastrando } = usePlanificador()
  if (deshabilitado) return {}
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(TIPO_ARRASTRE, id)
      e.dataTransfer.setData('text/plain', '')
      e.dataTransfer.effectAllowed = 'move'
      setArrastrando(id)
    },
    onDragEnd: () => setArrastrando(null),
  }
}
