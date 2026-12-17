import { useLayoutEffect } from 'react'
import { create } from 'zustand'
import type { Annotation, Stroke, TocItem } from '@/types/database'

export type DrawingTool = 'pen' | 'marker' | 'eraser'
export type ViewerRole = 'guest' | 'free' | 'premium'

/**
 * Estado del visor de temas.
 *
 * El store es global (zustand) pero sus datos son de UNA visita a un tema.
 * Cada componente del visor que usa esos datos llama a `enterTema(id)` al
 * montarse y a la función que devuelve al desmontarse:
 * - el primero en entrar (o el que entra en un tema distinto) empieza una
 *   visita nueva con el estado limpio;
 * - cuando sale el último, el estado se limpia.
 * Así, al volver a un tema (aunque sea el mismo, o con otra cuenta en la misma
 * pestaña) nunca quedan datos, revisiones ni marcas de "cargado" de la visita
 * anterior: nada se "cuela" de un tema, una visita o un usuario a otro.
 *
 * Dibujos y resumen distinguen entre carga desde el servidor (`load*`, no
 * cuenta como cambio) y edición del usuario (`set*`, incrementa `*Revision`).
 * Los componentes solo guardan cuando hay revisiones del usuario y los datos
 * de la visita actual ya se han cargado.
 */
interface ViewerState {
  /** Tema al que pertenecen los datos del store (null = ninguno). */
  temaId: number | null
  /** Visita actual (cambia cada vez que empieza una visita nueva). */
  visitId: number
  /**
   * Registra un componente del visor del tema `temaId`. Si es el primero de
   * la visita o el tema es otro, reinicia el estado. Devuelve la función que
   * lo da de baja; al darse de baja el último, se limpia el estado.
   * Pensado para un `useLayoutEffect`.
   */
  enterTema: (temaId: number) => () => void

  /** Rol del usuario en el tema actual (lo fija el visor). */
  userRole: ViewerRole
  setUserRole: (role: ViewerRole) => void

  // Dibujo
  drawingMode: boolean
  setDrawingMode: (v: boolean) => void
  activeTool: DrawingTool
  setActiveTool: (tool: DrawingTool) => void

  // Anotaciones (subrayados y notas)
  annotations: Annotation[]
  setAnnotations: (annotations: Annotation[]) => void
  addAnnotation: (annotation: Annotation) => void
  updateAnnotation: (id: string, patch: Partial<Annotation>) => void
  removeAnnotation: (id: string) => void
  /** Párrafo cuya nota está abierta (para abrirla desde la barra de selección). */
  openNotePid: string | null
  setOpenNotePid: (pid: string | null) => void

  // Resumen
  summary: string
  summaryLoaded: boolean
  summaryRevision: number
  /** Valor cargado del servidor para `temaId`; se ignora si ya no es el tema actual. */
  loadSummary: (temaId: number, content: string) => void
  /** Edición del usuario. */
  setSummary: (content: string) => void

  // Trazos de dibujo
  strokes: Stroke[]
  strokesLoaded: boolean
  strokesRevision: number
  /** Trazos cargados del servidor para `temaId`; se ignora si ya no es el tema actual. */
  loadStrokes: (temaId: number, strokes: Stroke[]) => void
  /** Edición del usuario (dibujar o limpiar). */
  setStrokes: (strokes: Stroke[]) => void

  // Índice (se rellena al cargar el contenido)
  toc: TocItem[]
  setToc: (toc: TocItem[]) => void

  /** "Aprendido" (la llama) del tema actual; null mientras no se sabe. */
  aprendido: boolean | null
  setAprendido: (aprendido: boolean | null) => void
}

const perTemaInitialState = {
  drawingMode: false,
  annotations: [] as Annotation[],
  openNotePid: null as string | null,
  summary: '',
  summaryLoaded: false,
  summaryRevision: 0,
  strokes: [] as Stroke[],
  strokesLoaded: false,
  strokesRevision: 0,
  toc: [] as TocItem[],
  aprendido: null as boolean | null,
}

/** Componentes registrados en la visita actual (ver `enterTema`). */
let visitConsumers = 0

export const useViewerStore = create<ViewerState>((set, get) => ({
  temaId: null,
  visitId: 0,
  enterTema: (temaId) => {
    const state = get()
    if (visitConsumers === 0 || state.temaId !== temaId) {
      visitConsumers = 0
      set({ temaId, visitId: state.visitId + 1, userRole: 'guest', ...perTemaInitialState })
    }
    visitConsumers++
    const visitId = get().visitId
    let released = false
    return () => {
      if (released) return
      released = true
      // Una baja de una visita ya terminada no afecta a la actual.
      if (get().visitId !== visitId) return
      visitConsumers--
      if (visitConsumers === 0) {
        set({ temaId: null, userRole: 'guest', ...perTemaInitialState })
      }
    }
  },

  userRole: 'guest',
  setUserRole: (userRole) => set({ userRole }),

  drawingMode: false,
  setDrawingMode: (v) => set({ drawingMode: v }),

  activeTool: 'pen',
  setActiveTool: (tool) => set({ activeTool: tool }),

  annotations: [],
  setAnnotations: (annotations) => set({ annotations }),
  addAnnotation: (annotation) =>
    set((state) => ({ annotations: [...state.annotations, annotation] })),
  updateAnnotation: (id, patch) =>
    set((state) => ({
      annotations: state.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    })),
  removeAnnotation: (id) =>
    set((state) => ({ annotations: state.annotations.filter((a) => a.id !== id) })),
  openNotePid: null,
  setOpenNotePid: (openNotePid) => set({ openNotePid }),

  summary: '',
  summaryLoaded: false,
  summaryRevision: 0,
  loadSummary: (temaId, content) => {
    if (get().temaId !== temaId) return
    set({ summary: content, summaryLoaded: true, summaryRevision: 0 })
  },
  setSummary: (content) =>
    set((state) => ({ summary: content, summaryRevision: state.summaryRevision + 1 })),

  strokes: [],
  strokesLoaded: false,
  strokesRevision: 0,
  loadStrokes: (temaId, strokes) => {
    if (get().temaId !== temaId) return
    set({ strokes, strokesLoaded: true, strokesRevision: 0 })
  },
  setStrokes: (strokes) =>
    set((state) => ({ strokes, strokesRevision: state.strokesRevision + 1 })),

  toc: [],
  setToc: (toc) => set({ toc }),

  aprendido: null,
  setAprendido: (aprendido) => set({ aprendido }),
}))

/**
 * Registra el componente en la visita al tema mientras esté montado (ver
 * `enterTema`). Va en un layout effect para que el estado se limpie antes de
 * pintar y antes de que arranquen las cargas (efectos normales).
 */
export function useTemaVisit(temaId: number): void {
  const enterTema = useViewerStore((s) => s.enterTema)
  useLayoutEffect(() => enterTema(temaId), [temaId, enterTema])
}
