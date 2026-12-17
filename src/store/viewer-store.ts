import { create } from 'zustand'
import type { Annotation, Stroke, TocItem } from '@/types/database'

export type DrawingTool = 'pen' | 'marker' | 'eraser'
export type ViewerRole = 'guest' | 'free' | 'premium'

/**
 * Estado del visor de temas.
 *
 * El store es global (zustand) pero los datos son de UN tema: `enterTema(id)`
 * los reinicia cuando se monta un tema distinto, de modo que nada (dibujos,
 * resumen, anotaciones, índice) se "cuela" de un tema a otro.
 *
 * Dibujos y resumen distinguen entre carga desde el servidor (`load*`, no
 * cuenta como cambio) y edición del usuario (`set*`, incrementa `*Revision`).
 * Los componentes solo guardan cuando hay revisiones del usuario y los datos
 * del tema actual ya se han cargado.
 */
interface ViewerState {
  /** Tema al que pertenecen los datos del store (null = ninguno). */
  temaId: number | null
  /** Reinicia el estado si `temaId` es distinto del actual. Idempotente. */
  enterTema: (temaId: number) => void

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
}

export const useViewerStore = create<ViewerState>((set, get) => ({
  temaId: null,
  enterTema: (temaId) => {
    if (get().temaId === temaId) return
    set({ temaId, ...perTemaInitialState })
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
}))
