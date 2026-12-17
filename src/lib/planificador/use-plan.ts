'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { createStore, useStore, type StoreApi } from 'zustand'
import { errorDetail, toDataError } from '@/lib/supabase/errors'
import {
  actualizarElemento,
  borrarElemento,
  crearElemento,
  listarPorRango,
  listarTemasPlanificados,
} from './datos'
import { finMes, inicioMes, sumarMeses } from './fechas'
import { LIMITES_PLAN, type FechaISO, type PlanEstudio, type PlanEstudioCambio } from './tipos'

/**
 * Estado del planificador en el navegador, con actualización optimista: cada
 * cambio se ve al momento y, si la base de datos lo rechaza o no hay red, se
 * deshace y se avisa.
 *
 * - Los elementos se cargan por meses (los que se están viendo) y se guardan
 *   en `porId`.
 * - `temasPlan` (id de fila → tema) cubre TODAS las fechas: es lo que usa la
 *   cobertura por bloque («temas planificados al menos una vez»).
 * - Un elemento recién añadido lleva un id provisional (`tmp:…`) hasta que la
 *   base de datos responde; mientras, no se puede tocar.
 */

type EstadoMes = 'cargando' | 'listo' | 'error'

interface PlanStore {
  porId: Record<string, PlanEstudio>
  /** Operaciones en curso por elemento. */
  pendientes: Record<string, number>
  meses: Record<string, EstadoMes>
  errorCarga: string | null
  temasPlan: Record<string, number>
  cobertura: 'cargando' | 'lista' | 'error'
}

export interface NuevoElemento {
  fecha: FechaISO
  tema_id?: number | null
  texto?: string | null
  nota?: string | null
  hecho?: boolean
}

export const esProvisional = (id: string) => id.startsWith('tmp:')

const claveMes = (f: FechaISO) => f.slice(0, 7)

function mesesEntre(desde: FechaISO, hasta: FechaISO): FechaISO[] {
  const meses: FechaISO[] = []
  for (let m = inicioMes(desde); m <= hasta; m = sumarMeses(m, 1)) meses.push(m)
  return meses
}

function idProvisional(): string {
  const aleatorio =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return `tmp:${aleatorio}`
}

/** Motivos propios del planificador para los códigos de la 0010 (23514, 23503). */
const MOTIVOS_PLAN = {
  too_large:
    'No cumple los límites del planificador: fechas de 2020 a 2100, texto de hasta 200 caracteres y nota de hasta 500.',
  not_found: 'El tema no es de esta oposición o ya no existe.',
}

function avisoDeshecho(accion: string, error: unknown) {
  toast.error(`No se ha podido ${accion}. Se ha deshecho el cambio.`, {
    description: toDataError(error, MOTIVOS_PLAN).message,
  })
}

/** Orden para un elemento nuevo al final del día. */
function siguienteOrden(porId: Record<string, PlanEstudio>, dia: FechaISO, excepto?: string): number {
  let max = -1
  for (const e of Object.values(porId)) {
    if (e.fecha === dia && e.id !== excepto && e.orden > max) max = e.orden
  }
  return Math.min(max + 1, LIMITES_PLAN.ordenMax)
}

export interface PlanAcciones {
  anadir: (nuevo: NuevoElemento) => Promise<boolean>
  cambiar: (id: string, cambio: PlanEstudioCambio, accion?: string) => Promise<boolean>
  mover: (id: string, fecha: FechaISO) => Promise<boolean>
  alternarHecho: (id: string) => Promise<boolean>
  borrar: (id: string) => Promise<boolean>
  recargar: () => void
}

export interface PlanVista extends PlanAcciones {
  elementos: PlanEstudio[]
  /** Elementos de cada día, por orden. */
  porDia: Map<FechaISO, PlanEstudio[]>
  pendientes: Record<string, number>
  /** ¿Están cargados todos los meses del rango pedido? */
  listo: boolean
  errorCarga: string | null
  /** Temas planificados al menos una vez (todas las fechas), o null si aún no se sabe. */
  temasPlanificados: Set<number> | null
}

/**
 * Plan de estudio de la oposición `oposicionId` para el rango [desde, hasta]
 * (se cargan los meses enteros que lo cubren).
 */
export function usePlan(oposicionId: string, userId: string, desde: FechaISO, hasta: FechaISO): PlanVista {
  // Un almacén por montaje: quien lo usa monta de nuevo el componente (key)
  // si cambian la oposición o la cuenta.
  const [store] = useState(nuevoStore)

  const porId = useStore(store, (s) => s.porId)
  const pendientes = useStore(store, (s) => s.pendientes)
  const meses = useStore(store, (s) => s.meses)
  const errorCarga = useStore(store, (s) => s.errorCarga)
  const temasPlan = useStore(store, (s) => s.temasPlan)
  const cobertura = useStore(store, (s) => s.cobertura)
  const [recarga, setRecarga] = useState(0)

  // Carga de los meses que faltan del rango.
  useEffect(() => {
    const estado = store.getState()
    const faltan = mesesEntre(desde, hasta).filter((m) => !estado.meses[claveMes(m)])
    if (faltan.length === 0) return
    const ini = faltan[0]
    const fin = finMes(faltan[faltan.length - 1])
    const claves = faltan.map(claveMes)
    store.setState((s) => ({ meses: { ...s.meses, ...Object.fromEntries(claves.map((k) => [k, 'cargando' as const])) } }))
    listarPorRango(oposicionId, ini, fin).then(
      (filas) => {
        store.setState((s) => {
          const porId = { ...s.porId }
          // Lo que diga la base de datos manda, salvo lo que se está guardando.
          for (const e of Object.values(porId)) {
            if (e.fecha >= ini && e.fecha <= fin && !s.pendientes[e.id] && !esProvisional(e.id)) delete porId[e.id]
          }
          for (const f of filas) if (!s.pendientes[f.id]) porId[f.id] = f
          return {
            porId,
            meses: { ...s.meses, ...Object.fromEntries(claves.map((k) => [k, 'listo' as const])) },
          }
        })
      },
      (error: unknown) => {
        store.setState((s) => ({
          errorCarga: errorDetail(error),
          meses: { ...s.meses, ...Object.fromEntries(claves.map((k) => [k, 'error' as const])) },
        }))
      },
    )
  }, [store, oposicionId, desde, hasta, recarga])

  // Cobertura: todos los temas planificados alguna vez.
  useEffect(() => {
    if (store.getState().cobertura !== 'cargando') return
    let cancelado = false
    listarTemasPlanificados(oposicionId).then(
      (filas) => {
        if (cancelado) return
        store.setState((s) => {
          const temasPlan: Record<string, number> = {}
          for (const f of filas) temasPlan[f.id] = f.tema_id
          // Lo añadido mientras tanto también cuenta.
          for (const e of Object.values(s.porId)) if (e.tema_id !== null) temasPlan[e.id] = e.tema_id
          return { temasPlan, cobertura: 'lista' }
        })
      },
      () => {
        if (!cancelado) store.setState({ cobertura: 'error' })
      },
    )
    return () => {
      cancelado = true
    }
  }, [store, oposicionId, recarga])

  const recargar = useCallback(() => {
    store.setState((s) => ({
      errorCarga: null,
      meses: Object.fromEntries(Object.entries(s.meses).filter(([, v]) => v !== 'error')),
      cobertura: s.cobertura === 'error' ? 'cargando' : s.cobertura,
    }))
    setRecarga((n) => n + 1)
  }, [store])

  const acciones = useMemo(() => crearAcciones(store, oposicionId, userId), [store, oposicionId, userId])

  const elementos = useMemo(() => Object.values(porId), [porId])
  const porDia = useMemo(() => {
    const mapa = new Map<FechaISO, PlanEstudio[]>()
    for (const e of elementos) {
      const lista = mapa.get(e.fecha)
      if (lista) lista.push(e)
      else mapa.set(e.fecha, [e])
    }
    for (const lista of mapa.values()) {
      lista.sort((a, b) => a.orden - b.orden || a.created_at.localeCompare(b.created_at))
    }
    return mapa
  }, [elementos])

  const listo = mesesEntre(desde, hasta).every((m) => meses[claveMes(m)] === 'listo')
  const temasPlanificados = useMemo(
    () => (cobertura === 'lista' ? new Set(Object.values(temasPlan)) : null),
    [cobertura, temasPlan],
  )

  return {
    ...acciones,
    recargar,
    elementos,
    porDia,
    pendientes,
    listo,
    errorCarga,
    temasPlanificados,
  }
}

function nuevoStore(): StoreApi<PlanStore> {
  return createStore<PlanStore>(() => ({
    porId: {},
    pendientes: {},
    meses: {},
    errorCarga: null,
    temasPlan: {},
    cobertura: 'cargando',
  }))
}

function crearAcciones(store: StoreApi<PlanStore>, oposicionId: string, userId: string): Omit<PlanAcciones, 'recargar'> {
  const empezar = (id: string) =>
    store.setState((s) => ({ pendientes: { ...s.pendientes, [id]: (s.pendientes[id] ?? 0) + 1 } }))
  const terminar = (id: string) =>
    store.setState((s) => {
      const pendientes = { ...s.pendientes }
      if ((pendientes[id] ?? 0) <= 1) delete pendientes[id]
      else pendientes[id] -= 1
      return { pendientes }
    })
  const fijarTema = (id: string, temaId: number | null | undefined) =>
    store.setState((s) => {
      const temasPlan = { ...s.temasPlan }
      if (temaId === null || temaId === undefined) delete temasPlan[id]
      else temasPlan[id] = temaId
      return { temasPlan }
    })

  async function anadir(nuevo: NuevoElemento): Promise<boolean> {
    const tmp = idProvisional()
    const ahora = new Date().toISOString()
    const orden = siguienteOrden(store.getState().porId, nuevo.fecha)
    const local: PlanEstudio = {
      id: tmp,
      user_id: userId,
      oposicion_id: oposicionId,
      fecha: nuevo.fecha,
      tema_id: nuevo.tema_id ?? null,
      texto: nuevo.texto ?? null,
      nota: nuevo.nota ?? null,
      hecho: nuevo.hecho ?? false,
      orden,
      created_at: ahora,
      updated_at: ahora,
    }
    store.setState((s) => ({ porId: { ...s.porId, [tmp]: local } }))
    fijarTema(tmp, local.tema_id)
    try {
      const fila = await crearElemento({
        oposicion_id: oposicionId,
        fecha: local.fecha,
        tema_id: local.tema_id,
        texto: local.texto,
        nota: local.nota,
        hecho: local.hecho,
        orden,
      })
      store.setState((s) => {
        const porId = { ...s.porId }
        delete porId[tmp]
        porId[fila.id] = fila
        return { porId }
      })
      fijarTema(tmp, null)
      fijarTema(fila.id, fila.tema_id)
      return true
    } catch (error) {
      store.setState((s) => {
        const porId = { ...s.porId }
        delete porId[tmp]
        return { porId }
      })
      fijarTema(tmp, null)
      avisoDeshecho('añadir el elemento', error)
      return false
    }
  }

  async function cambiar(id: string, cambio: PlanEstudioCambio, accion = 'guardar el cambio'): Promise<boolean> {
    const previo = store.getState().porId[id]
    if (!previo || esProvisional(id)) return false
    const claves = Object.keys(cambio) as Array<keyof PlanEstudioCambio>
    store.setState((s) => ({ porId: { ...s.porId, [id]: { ...s.porId[id], ...cambio } } }))
    if ('tema_id' in cambio) fijarTema(id, cambio.tema_id)
    empezar(id)
    try {
      const fila = await actualizarElemento(id, cambio)
      terminar(id)
      // Si hay otro cambio en curso, su resultado ya traerá la fila buena.
      if (!store.getState().pendientes[id]) {
        store.setState((s) => (s.porId[id] ? { porId: { ...s.porId, [id]: fila } } : {}))
      }
      return true
    } catch (error) {
      terminar(id)
      // Se deshacen solo los campos de este cambio que nadie ha vuelto a tocar.
      store.setState((s) => {
        const actual = s.porId[id]
        if (!actual) return {}
        const revertido: PlanEstudio = { ...actual }
        for (const k of claves) {
          if (actual[k] === cambio[k]) (revertido as Record<string, unknown>)[k] = previo[k]
        }
        return { porId: { ...s.porId, [id]: revertido } }
      })
      if ('tema_id' in cambio) fijarTema(id, store.getState().porId[id]?.tema_id ?? null)
      avisoDeshecho(accion, error)
      return false
    }
  }

  function mover(id: string, fecha: FechaISO): Promise<boolean> {
    const actual = store.getState().porId[id]
    if (!actual || actual.fecha === fecha) return Promise.resolve(false)
    return cambiar(id, { fecha, orden: siguienteOrden(store.getState().porId, fecha, id) }, 'mover el elemento')
  }

  function alternarHecho(id: string): Promise<boolean> {
    const actual = store.getState().porId[id]
    if (!actual) return Promise.resolve(false)
    return cambiar(id, { hecho: !actual.hecho }, actual.hecho ? 'desmarcar el elemento' : 'marcar el elemento como hecho')
  }

  async function borrar(id: string): Promise<boolean> {
    const previo = store.getState().porId[id]
    if (!previo || esProvisional(id)) return false
    store.setState((s) => {
      const porId = { ...s.porId }
      delete porId[id]
      return { porId }
    })
    fijarTema(id, null)
    empezar(id)
    try {
      await borrarElemento(id)
      terminar(id)
      toast.success('Elemento borrado.', {
        action: {
          label: 'Deshacer',
          onClick: () => {
            void anadir({
              fecha: previo.fecha,
              tema_id: previo.tema_id,
              texto: previo.texto,
              nota: previo.nota,
              hecho: previo.hecho,
            })
          },
        },
      })
      return true
    } catch (error) {
      terminar(id)
      store.setState((s) => ({ porId: { ...s.porId, [id]: previo } }))
      fijarTema(id, previo.tema_id)
      avisoDeshecho('borrar el elemento', error)
      return false
    }
  }

  return { anadir, cambiar, mover, alternarHecho, borrar }
}
