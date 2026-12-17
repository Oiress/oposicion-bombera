'use client'

import { useEffect } from 'react'
import { create } from 'zustand'
import { toast } from 'sonner'
import { useSessionStore, type AuthStatus } from '@/lib/auth/session'
import { toDataError } from '@/lib/supabase/errors'
import {
  borrarApartado,
  cambiarEstadoApartado,
  cargarOposicionDeTemas,
  cargarRepasoUsuaria,
  insertarApartado,
  tituloParaGuardar,
} from './datos'
import { esNivelApartado, type RepasoApartado, type RepasoEstado } from './tipos'

/**
 * Estado compartido del Taller del repaso: los apartados de la usuaria con
 * sesión, cargados una vez (como mucho 2 000 filas pequeñas) y compartidos por
 * el botón del índice, el del encabezado, el contador de la barra y la página
 * del taller, para que todos cambien a la vez.
 *
 * Los cambios son optimistas: se ven al momento y, si la base de datos los
 * rechaza o no hay red, se deshacen y se avisa.
 */

export type CargaRepaso = 'inactivo' | 'cargando' | 'listo' | 'error'

interface RepasoState {
  /** Usuaria a la que pertenecen los datos (null = sin sesión). */
  userId: string | null
  carga: CargaRepaso
  filas: RepasoApartado[]
  /** Oposición (slug) de cada tema con apartados, para el contador por oposición. */
  oposicionDeTema: Record<number, string>
  /** Apartados con una escritura en curso (clave `tema|ancla`). */
  ocupados: Record<string, true>
}

const INICIAL: RepasoState = {
  userId: null,
  carga: 'inactivo',
  filas: [],
  oposicionDeTema: {},
  ocupados: {},
}

export const useRepasoStore = create<RepasoState>(() => ({ ...INICIAL }))

const set = useRepasoStore.setState
const get = useRepasoStore.getState

export function claveApartado(temaId: number, ancla: string): string {
  return `${temaId}|${ancla}`
}

/** Cambia de usuaria: cada carga y escritura se ignora si al volver es otra. */
let generacion = 0
let cargadoEn = 0
let cargaEnCurso: Promise<void> | null = null

function idLocal(): string {
  const aleatorio =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  return `local-${aleatorio}`
}

function marcarOcupado(clave: string, ocupado: boolean) {
  set((s) => {
    const ocupados = { ...s.ocupados }
    if (ocupado) ocupados[clave] = true
    else delete ocupados[clave]
    return { ocupados }
  })
}

function motivo(error: unknown): string {
  return toDataError(error).message
}

// ── Carga ─────────────────────────────────────────────────────────────────────

async function completarOposiciones(gen: number) {
  const { filas, oposicionDeTema } = get()
  const faltan = [...new Set(filas.map((f) => f.tema_id))].filter((id) => !(id in oposicionDeTema))
  if (faltan.length === 0) return
  try {
    const nuevas = await cargarOposicionDeTemas(faltan)
    if (gen !== generacion) return
    set((s) => ({ oposicionDeTema: { ...s.oposicionDeTema, ...nuevas } }))
  } catch {
    // Sin esto solo falta el contador de la barra; no merece un aviso.
  }
}

/** (Re)carga los apartados de la usuaria actual. */
export function recargarRepaso(): Promise<void> {
  if (cargaEnCurso) return cargaEnCurso
  const { userId } = get()
  if (!userId) return Promise.resolve()
  const gen = generacion
  if (get().carga !== 'listo') set({ carga: 'cargando' })
  cargaEnCurso = cargarRepasoUsuaria()
    .then(
      (filas) => {
        if (gen !== generacion) return
        cargadoEn = Date.now()
        set((s) => {
          // Lo que está a medio guardar manda sobre lo que llega de la red.
          const ocupadas = new Set(Object.keys(s.ocupados))
          const locales = s.filas.filter((f) => ocupadas.has(claveApartado(f.tema_id, f.ancla)))
          const remotas = filas.filter((f) => !ocupadas.has(claveApartado(f.tema_id, f.ancla)))
          return { filas: [...remotas, ...locales], carga: 'listo' }
        })
        void completarOposiciones(gen)
      },
      () => {
        if (gen !== generacion) return
        if (get().carga !== 'listo') set({ carga: 'error' })
      },
    )
    .finally(() => {
      cargaEnCurso = null
    })
  return cargaEnCurso
}

/** Ajusta el estado a la sesión: carga al entrar, limpia al salir o cambiar de cuenta. */
export function sincronizarRepasoConSesion(status: AuthStatus, userId: string | null): void {
  if (status === 'loading') return
  const actual = get().userId
  if (status === 'signed-in' && userId) {
    if (actual === userId) {
      if (get().carga === 'inactivo' || get().carga === 'error') void recargarRepaso()
      return
    }
    generacion++
    cargaEnCurso = null
    set({ ...INICIAL, userId, carga: 'cargando' })
    void recargarRepaso()
    return
  }
  if (actual !== null || get().carga !== 'inactivo') {
    generacion++
    cargaEnCurso = null
    set({ ...INICIAL })
  }
}

let suscriptores = 0
let quitarEscucha: (() => void) | null = null

function instalarEscucha() {
  const alCambiarSesion = (s: { status: AuthStatus; user: { id: string } | null }) =>
    sincronizarRepasoConSesion(s.status, s.user?.id ?? null)
  alCambiarSesion(useSessionStore.getState())
  const quitarSesion = useSessionStore.subscribe(alCambiarSesion)
  // Al volver a la pestaña, se recarga por si se cambió algo en otra.
  const alVolver = () => {
    if (document.visibilityState === 'visible' && get().carga === 'listo' && Date.now() - cargadoEn > 30_000) {
      void recargarRepaso()
    }
  }
  document.addEventListener('visibilitychange', alVolver)
  return () => {
    quitarSesion()
    document.removeEventListener('visibilitychange', alVolver)
  }
}

/**
 * Mantiene el estado del repaso al día con la sesión. Lo montan la barra
 * superior, el botón y la página del taller (basta con uno; repetirlo no
 * duplica nada).
 */
export function useRepasoSesion(): void {
  useEffect(() => {
    if (suscriptores++ === 0) quitarEscucha = instalarEscucha()
    return () => {
      if (--suscriptores === 0) {
        quitarEscucha?.()
        quitarEscucha = null
      }
    }
  }, [])
}

// ── Escrituras optimistas ─────────────────────────────────────────────────────

export interface DatosApartado {
  temaId: number
  ancla: string
  titulo: string
  nivel: number
  orden: number
}

function puedeEscribir(): boolean {
  const { userId, carga } = get()
  return !!userId && carga === 'listo'
}

/** Añade un apartado al taller. Devuelve true si se ha guardado. */
export async function anadirApartado(datos: DatosApartado): Promise<boolean> {
  if (!puedeEscribir()) return false
  const clave = claveApartado(datos.temaId, datos.ancla)
  const s = get()
  if (s.ocupados[clave]) return false
  if (s.filas.some((f) => f.tema_id === datos.temaId && f.ancla === datos.ancla)) return true
  if (!esNivelApartado(datos.nivel)) {
    toast.error('Este apartado no se puede añadir al Taller del repaso')
    return false
  }
  const gen = generacion
  const ahora = new Date().toISOString()
  const temporal: RepasoApartado = {
    id: idLocal(),
    user_id: s.userId ?? '',
    tema_id: datos.temaId,
    ancla: datos.ancla,
    titulo: tituloParaGuardar(datos.titulo),
    nivel: datos.nivel,
    orden: datos.orden,
    estado: 'pendiente',
    repasado_at: null,
    created_at: ahora,
    updated_at: ahora,
  }
  marcarOcupado(clave, true)
  set((st) => ({ filas: [...st.filas, temporal] }))
  try {
    const fila = await insertarApartado({
      tema_id: datos.temaId,
      ancla: datos.ancla,
      titulo: datos.titulo,
      nivel: datos.nivel,
      orden: datos.orden,
    })
    if (gen !== generacion) return false
    set((st) => ({ filas: st.filas.map((f) => (f.id === temporal.id ? fila : f)) }))
    void completarOposiciones(gen)
    return true
  } catch (error) {
    if (gen !== generacion) return false
    set((st) => ({ filas: st.filas.filter((f) => f.id !== temporal.id) }))
    toast.error(`No se ha podido añadir “${temporal.titulo}” al Taller del repaso`, {
      description: motivo(error),
    })
    return false
  } finally {
    if (gen === generacion) marcarOcupado(clave, false)
  }
}

interface OpcionesQuitar {
  /** Aviso con «Deshacer» al terminar (en la página del taller). */
  conDeshacer?: boolean
}

/** Quita un apartado del taller. Devuelve true si se ha quitado. */
export async function quitarApartado(id: string, opciones: OpcionesQuitar = {}): Promise<boolean> {
  if (!puedeEscribir()) return false
  const s = get()
  const indice = s.filas.findIndex((f) => f.id === id)
  if (indice < 0) return true
  const fila = s.filas[indice]
  const clave = claveApartado(fila.tema_id, fila.ancla)
  if (s.ocupados[clave]) return false
  const gen = generacion
  marcarOcupado(clave, true)
  set((st) => ({ filas: st.filas.filter((f) => f.id !== id) }))
  try {
    await borrarApartado(id)
    if (gen !== generacion) return false
    if (opciones.conDeshacer) {
      toast(`Has quitado “${fila.titulo}” del Taller del repaso`, {
        duration: 8000,
        action: { label: 'Deshacer', onClick: () => void restaurarApartado(fila) },
      })
    }
    return true
  } catch (error) {
    if (gen !== generacion) return false
    set((st) => {
      if (st.filas.some((f) => f.id === id)) return st
      const filas = [...st.filas]
      filas.splice(Math.min(indice, filas.length), 0, fila)
      return { filas }
    })
    toast.error(`No se ha podido quitar “${fila.titulo}” del Taller del repaso`, {
      description: motivo(error),
    })
    return false
  } finally {
    if (gen === generacion) marcarOcupado(clave, false)
  }
}

/** Vuelve a añadir un apartado quitado (el «Deshacer» de quitar). */
async function restaurarApartado(fila: RepasoApartado): Promise<void> {
  const ok = await anadirApartado({
    temaId: fila.tema_id,
    ancla: fila.ancla,
    titulo: fila.titulo,
    nivel: fila.nivel,
    orden: fila.orden,
  })
  if (!ok || fila.estado !== 'repasado') return
  const nueva = get().filas.find((f) => f.tema_id === fila.tema_id && f.ancla === fila.ancla)
  if (nueva) await cambiarEstado(nueva.id, 'repasado')
}

interface OpcionesEstado {
  /** Aviso con «Deshacer» al terminar (en la página del taller). */
  conDeshacer?: boolean
}

/** Marca un apartado como repasado o lo devuelve a pendiente. */
export async function cambiarEstado(
  id: string,
  estado: RepasoEstado,
  opciones: OpcionesEstado = {},
): Promise<boolean> {
  if (!puedeEscribir()) return false
  const s = get()
  const anterior = s.filas.find((f) => f.id === id)
  if (!anterior) return false
  if (anterior.estado === estado) return true
  const clave = claveApartado(anterior.tema_id, anterior.ancla)
  if (s.ocupados[clave]) return false
  const gen = generacion
  marcarOcupado(clave, true)
  const optimista: RepasoApartado = {
    ...anterior,
    estado,
    repasado_at: estado === 'repasado' ? new Date().toISOString() : null,
  }
  set((st) => ({ filas: st.filas.map((f) => (f.id === id ? optimista : f)) }))
  try {
    const fila = await cambiarEstadoApartado(id, estado)
    if (gen !== generacion) return false
    if (!fila) {
      // Se quitó en otra pestaña o dispositivo.
      set((st) => ({ filas: st.filas.filter((f) => f.id !== id) }))
      toast('Ese apartado ya no estaba en el Taller del repaso')
      return false
    }
    set((st) => ({ filas: st.filas.map((f) => (f.id === id ? fila : f)) }))
    if (opciones.conDeshacer) {
      const texto =
        estado === 'repasado'
          ? `“${anterior.titulo}” pasa a Repasados`
          : `“${anterior.titulo}” vuelve a estar pendiente`
      toast(texto, {
        duration: 8000,
        action: { label: 'Deshacer', onClick: () => void cambiarEstado(id, anterior.estado) },
      })
    }
    return true
  } catch (error) {
    if (gen !== generacion) return false
    set((st) => ({ filas: st.filas.map((f) => (f.id === id ? anterior : f)) }))
    toast.error(
      estado === 'repasado'
        ? `No se ha podido marcar “${anterior.titulo}” como repasado`
        : `No se ha podido volver a dejar pendiente “${anterior.titulo}”`,
      { description: motivo(error) },
    )
    return false
  } finally {
    if (gen === generacion) marcarOcupado(clave, false)
  }
}

export const marcarRepasado = (id: string, opciones?: OpcionesEstado) =>
  cambiarEstado(id, 'repasado', opciones)
export const volverAPendiente = (id: string, opciones?: OpcionesEstado) =>
  cambiarEstado(id, 'pendiente', opciones)

/** Añade o quita según esté o no en el taller (para BotonRepaso). */
export function alternarApartado(datos: DatosApartado): Promise<boolean> {
  const fila = get().filas.find((f) => f.tema_id === datos.temaId && f.ancla === datos.ancla)
  return fila ? quitarApartado(fila.id) : anadirApartado(datos)
}

// ── Lecturas para componentes ─────────────────────────────────────────────────

/** Fila de ese apartado (o null) y si hay una escritura en curso. */
export function useApartadoEnRepaso(temaId: number, ancla: string) {
  const fila = useRepasoStore(
    (s) => s.filas.find((f) => f.tema_id === temaId && f.ancla === ancla) ?? null,
  )
  const ocupado = useRepasoStore((s) => !!s.ocupados[claveApartado(temaId, ancla)])
  const carga = useRepasoStore((s) => s.carga)
  return { fila, ocupado, carga }
}

/** Apartados del tema `temaId` en el taller (los dos estados). */
export function useApartadosDeTema(temaId: number): RepasoApartado[] {
  // Selección estable: se filtra fuera del selector.
  const filas = useRepasoStore((s) => s.filas)
  return filas.filter((f) => f.tema_id === temaId)
}

/**
 * Pendientes de una oposición (o de todas si no se indica). null mientras no
 * se sabe.
 */
export function usePendientes(oposicion?: string | null): number | null {
  return useRepasoStore((s) => {
    if (s.carga !== 'listo') return null
    let n = 0
    for (const f of s.filas) {
      if (f.estado !== 'pendiente') continue
      if (oposicion && s.oposicionDeTema[f.tema_id] !== oposicion) continue
      n++
    }
    return n
  })
}
