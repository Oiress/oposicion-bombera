import { create } from 'zustand'
import type { CambioOrden } from '@/lib/personalizacion/orden'
import type { EdicionTruco, Inserto } from '@/lib/personalizacion/tipos'

/**
 * Estado de lo que la usuaria añade al tema que está leyendo: textos e
 * imágenes (insertos), su versión de las mnemotecnias y la interfaz para
 * colocarlos. Es de UNA visita: `empezar(temaId)` lo limpia al abrir un tema.
 *
 * Va aparte de viewer-store para que cada bloque del tema se suscriba solo a
 * lo suyo (los insertos de su ancla) y no se repinte el tema entero.
 */

export type Carga = 'cargando' | 'listo' | 'error'

/** Qué se está colocando: un inserto nuevo o uno que se mueve. */
export type Colocando = { accion: 'texto' | 'imagen' } | { accion: 'mover'; id: string }

/** Editor de un inserto nuevo abierto en una ancla. */
export interface Nuevo {
  tipo: 'texto' | 'imagen'
  ancla: string | null
}

interface PersonalizacionState {
  temaId: number | null
  empezar: (temaId: number) => void
  /** Al salir del tema: se olvida todo. */
  terminar: (temaId: number) => void

  insertos: Inserto[]
  cargaInsertos: Carga
  setInsertos: (temaId: number, insertos: Inserto[]) => void
  setCargaInsertos: (carga: Carga) => void
  ponerInserto: (inserto: Inserto) => void
  quitarInserto: (id: string) => void
  aplicarOrden: (cambios: CambioOrden[]) => void

  ediciones: Record<string, EdicionTruco>
  cargaEdiciones: Carga
  setEdiciones: (temaId: number, ediciones: EdicionTruco[]) => void
  setCargaEdiciones: (carga: Carga) => void
  ponerEdicion: (edicion: EdicionTruco) => void
  quitarEdicion: (clave: string) => void

  /** URL firmadas de las imágenes: ruta → { url, caduca (ms) }. */
  urls: Record<string, { url: string | null; caduca: number }>
  ponerUrls: (urls: Map<string, string | null>, caduca: number) => void

  colocando: Colocando | null
  setColocando: (c: Colocando | null) => void
  nuevo: Nuevo | null
  setNuevo: (n: Nuevo | null) => void

  /** data-pid que hay en el contenido pintado (null = aún no se ha medido). */
  pids: Set<string> | null
  /** data-pid que admiten añadidos detrás (bloques sin otros bloques dentro), en orden. */
  anclas: string[]
  setPids: (pids: Set<string>, anclas: string[]) => void

  /** Cajón abierto (índice o resumen) cuando los paneles van plegados. */
  panel: 'indice' | 'resumen' | null
  setPanel: (panel: 'indice' | 'resumen' | null) => void
}

const porVisita = {
  insertos: [] as Inserto[],
  cargaInsertos: 'cargando' as Carga,
  ediciones: {} as Record<string, EdicionTruco>,
  cargaEdiciones: 'cargando' as Carga,
  urls: {} as Record<string, { url: string | null; caduca: number }>,
  colocando: null as Colocando | null,
  nuevo: null as Nuevo | null,
  pids: null as Set<string> | null,
  anclas: [] as string[],
}

export const usePersonalizacion = create<PersonalizacionState>((set, get) => ({
  temaId: null,
  empezar: (temaId) => set({ temaId, ...porVisita }),
  terminar: (temaId) => {
    if (get().temaId === temaId) set({ temaId: null, ...porVisita, panel: null })
  },

  ...porVisita,

  setInsertos: (temaId, insertos) => {
    if (get().temaId !== temaId) return
    set({ insertos, cargaInsertos: 'listo' })
  },
  setCargaInsertos: (cargaInsertos) => set({ cargaInsertos }),
  ponerInserto: (inserto) =>
    set((s) => {
      if (s.temaId !== inserto.tema_id) return s
      const existe = s.insertos.some((i) => i.id === inserto.id)
      return {
        insertos: existe ? s.insertos.map((i) => (i.id === inserto.id ? inserto : i)) : [...s.insertos, inserto],
      }
    }),
  quitarInserto: (id) => set((s) => ({ insertos: s.insertos.filter((i) => i.id !== id) })),
  aplicarOrden: (cambios) =>
    set((s) => {
      const porId = new Map(cambios.map((c) => [c.id, c]))
      return {
        insertos: s.insertos.map((i) => {
          const c = porId.get(i.id)
          return c ? { ...i, ancla_pid: c.ancla_pid, orden: c.orden } : i
        }),
      }
    }),

  setEdiciones: (temaId, ediciones) => {
    if (get().temaId !== temaId) return
    set({ ediciones: Object.fromEntries(ediciones.map((e) => [e.clave, e])), cargaEdiciones: 'listo' })
  },
  setCargaEdiciones: (cargaEdiciones) => set({ cargaEdiciones }),
  ponerEdicion: (edicion) =>
    set((s) => (s.temaId === edicion.tema_id ? { ediciones: { ...s.ediciones, [edicion.clave]: edicion } } : s)),
  quitarEdicion: (clave) =>
    set((s) => {
      const ediciones = { ...s.ediciones }
      delete ediciones[clave]
      return { ediciones }
    }),

  ponerUrls: (urls, caduca) =>
    set((s) => {
      const siguiente = { ...s.urls }
      for (const [ruta, url] of urls) siguiente[ruta] = { url, caduca }
      return { urls: siguiente }
    }),

  setColocando: (colocando) => set({ colocando, ...(colocando ? { nuevo: null } : {}) }),
  setNuevo: (nuevo) => set({ nuevo, ...(nuevo ? { colocando: null } : {}) }),

  setPids: (pids, anclas) => set({ pids, anclas }),

  panel: null,
  setPanel: (panel) => set({ panel }),
}))
