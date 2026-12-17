'use client'

import { useRef, useEffect, useCallback, useState } from 'react'
import { useTheme } from 'next-themes'
import { useDebouncedCallback } from 'use-debounce'
import { toast } from 'sonner'
import { VIEWER_LIMITS } from '@/lib/schemas'
import { useTemaVisit, useViewerStore, type DrawingTool } from '@/store/viewer-store'
import type { Stroke } from '@/types/database'
import { errorDetail } from '@/lib/supabase/errors'
import { byteLength, registerUnloadSave, UNLOAD_PRIORITY } from './unload-saver'
import { drawingSave, fetchStrokes, saveStrokes } from './viewer-data'
import { getScrollContainer } from './progress-tracker'
import { useModoVisor } from '@/lib/personalizacion/modo-visor'
import {
  anclarTrazo,
  colocarTrazos,
  esAntiguo,
  type Caja,
  type TrazoColocado,
} from './dibujo-anclado'

interface DrawingCanvasProps {
  temaId: number
  canAnnotate: boolean
}

/**
 * Color que se guarda para los trazos de lápiz. Se mantiene el valor histórico
 * para no cambiar el formato guardado; al pintar se interpreta como "tinta" y
 * se adapta al tema claro/oscuro (ver `inkColor`).
 */
export const PEN_COLOR = '#1e293b'
const MARKER_COLOR = '#facc15'
const INK_LIGHT = '#1e293b'
const INK_DARK = '#e2e8f0'

/** Los trazos guardados con el color de lápiz por defecto se pintan con la tinta del tema. */
function inkColor(color: string, dark: boolean): string {
  if (color.toLowerCase() === PEN_COLOR) return dark ? INK_DARK : INK_LIGHT
  return color
}

function applyToolStyle(
  ctx: CanvasRenderingContext2D,
  tool: DrawingTool,
  color: string,
  width: number,
  dark: boolean,
) {
  if (tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineWidth = 20
    ctx.globalAlpha = 1
  } else if (tool === 'marker') {
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineWidth = 12
    ctx.globalAlpha = 0.4
    ctx.strokeStyle = MARKER_COLOR
  } else {
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineWidth = width
    ctx.globalAlpha = 1
    ctx.strokeStyle = inkColor(color, dark)
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
}

// ── Límites (VIEWER_LIMITS; la base de datos tiene los mismos en CHECK) ───────

/** Margen bajo el tope de tamaño del dibujo de un tema (4 MB de JSON). */
const MAX_BODY_BYTES = VIEWER_LIMITS.maxBodyBytes - 64 * 1024

const FULL_DRAWING_TEXT = 'Has llegado al máximo de dibujo que se puede guardar en este tema.'

/**
 * Coordenadas en píxeles con 1 decimal. Con el escalado de Windows (125 %,
 * 150 %) salen con muchos decimales y cada punto ocupaba ~48 bytes de JSON;
 * así ocupa ~25 y el tope de 100 000 puntos cabe de sobra en 4 MB.
 */
function roundCoord(value: number): number {
  return Math.round(value * 10) / 10
}

/**
 * Versión compacta de un trazo: coordenadas con 1 decimal. Los trazos nuevos
 * ya nacen así; esto redondea los antiguos al guardarlos. Los trazos no se
 * mutan, así que se cachean.
 */
const compactCache = new WeakMap<Stroke, Stroke>()
function compactStroke(stroke: Stroke): Stroke {
  let compact = compactCache.get(stroke)
  if (!compact) {
    compact = {
      ...stroke,
      points: stroke.points.map((p) => ({ x: roundCoord(p.x), y: roundCoord(p.y) })),
    }
    compactCache.set(stroke, compact)
  }
  return compact
}

/** Lo que se guarda (siempre compacto). */
function compactStrokes(strokes: Stroke[]): Stroke[] {
  return strokes.map(compactStroke)
}

/** Bytes de cada trazo serializado (los trazos no se mutan: se cachean). */
const strokeBytesCache = new WeakMap<Stroke, number>()
function strokeBytes(stroke: Stroke): number {
  let bytes = strokeBytesCache.get(stroke)
  if (bytes === undefined) {
    bytes = byteLength(JSON.stringify(compactStroke(stroke)))
    strokeBytesCache.set(stroke, bytes)
  }
  return bytes
}

function totalPoints(strokes: Stroke[]): number {
  return strokes.reduce((n, s) => n + s.points.length, 0)
}

/** Tamaño del JSON de los trazos guardados: {"strokes":[a,b,…]} */
function bodyBytes(strokes: Stroke[]): number {
  const separators = Math.max(0, strokes.length - 1)
  return '{"strokes":[]}'.length + separators + strokes.reduce((n, s) => n + strokeBytes(s), 0)
}

const MAX_STROKES_TEXT = `Has llegado al máximo de ${VIEWER_LIMITS.maxStrokes.toLocaleString('es-ES')} trazos en este tema.`

/** Motivo por el que no cabe ni un trazo más, o null si aún queda sitio. */
function drawingFullProblem(strokes: Stroke[]): string | null {
  if (strokes.length >= VIEWER_LIMITS.maxStrokes) return MAX_STROKES_TEXT
  if (totalPoints(strokes) >= VIEWER_LIMITS.maxTotalPoints) return FULL_DRAWING_TEXT
  return null
}

/** Motivo por el que `next` no cabe junto a `strokes`, o null si cabe. */
function drawingLimitProblem(strokes: Stroke[], next: Stroke): string | null {
  if (strokes.length + 1 > VIEWER_LIMITS.maxStrokes) return MAX_STROKES_TEXT
  if (totalPoints(strokes) + next.points.length > VIEWER_LIMITS.maxTotalPoints) {
    return FULL_DRAWING_TEXT
  }
  if (bodyBytes(strokes) + 1 + strokeBytes(next) > MAX_BODY_BYTES) {
    return 'El dibujo de este tema ha llegado al tamaño máximo que se puede guardar.'
  }
  return null
}

/** Qué ha pasado con el trazo en curso al llegar al límite. */
type LimitOutcome = 'discarded' | 'cut' | 'not-started'

const LIMIT_OUTCOME_TEXT: Record<LimitOutcome, string> = {
  discarded: 'El último trazo no se ha guardado.',
  cut: 'El trazo se ha cortado en este punto.',
  'not-started': '',
}

function warnDrawingLimit(reason: string, outcome: LimitOutcome) {
  const parts = [
    reason,
    LIMIT_OUTCOME_TEXT[outcome],
    'Puedes usar «Limpiar dibujo» para empezar de nuevo (lo borrado con la goma también ocupa espacio).',
  ]
  toast.error('No caben más trazos en este tema', {
    id: 'drawing-limit',
    description: parts.filter(Boolean).join(' '),
  })
}

interface PendingDrawing {
  temaId: number
  strokes: Stroke[]
}

type Point = { x: number; y: number }

// ── Lienzo en teselas ─────────────────────────────────────────────────────────
//
// Un único canvas del alto del tema superaba el máximo de los navegadores
// (65 535 px por lado en Chrome; ~16,7 Mpx de área en Safari de iPhone/iPad) y
// tapaba el texto con blanco. Ahora el dibujo se pinta en teselas de alto fijo
// y SOLO las que están en pantalla (más una por arriba y otra por abajo); las
// demás se liberan. Así ningún canvas pasa de TESELA × ancho × densidad².

/** Alto de cada tesela, en px CSS. */
const TESELA = 512
/** Densidad máxima de las teselas (más no se nota y gasta memoria). */
const DENSIDAD_MAX = 2
/** Área máxima de una tesela en píxeles reales (muy por debajo del límite de Safari). */
const AREA_MAX = 8_000_000

function pintarTrazo(ctx: CanvasRenderingContext2D, t: TrazoColocado, dark: boolean) {
  const pts = t.puntos
  if (pts.length < 2) return
  ctx.save()
  applyToolStyle(ctx, t.trazo.tool, t.trazo.color, t.trazo.width, dark)
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  ctx.stroke()
  ctx.restore()
}

export function DrawingCanvas({ temaId, canAnnotate }: DrawingCanvasProps) {
  /** Capa del tamaño del tema; dentro van las teselas (sin hijos de React). */
  const containerRef = useRef<HTMLDivElement>(null)
  const teselasRef = useRef<HTMLDivElement>(null)
  const isDrawing = useRef(false)
  const currentPoints = useRef<Point[]>([])
  /** Lo que el usuario ha cambiado en esta visita y aún no se ha enviado. */
  const pendingRef = useRef<PendingDrawing | null>(null)
  /** Tema cuyos trazos ha cargado ESTA visita (null = aún no). */
  const loadedTemaRef = useRef<number | null>(null)

  const drawingMode = useViewerStore((s) => s.drawingMode)
  const activeTool = useViewerStore((s) => s.activeTool)
  const strokes = useViewerStore((s) => s.strokes)
  const strokesLoaded = useViewerStore((s) => s.strokesLoaded)
  const strokesRevision = useViewerStore((s) => s.strokesRevision)
  const loadStrokes = useViewerStore((s) => s.loadStrokes)
  const setStrokes = useViewerStore((s) => s.setStrokes)

  const [modo, setModo] = useModoVisor()
  const amplio = modo === 'amplio'

  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme === 'dark'

  const strokesRef = useRef(strokes)
  const darkRef = useRef(dark)
  const amplioRef = useRef(amplio)
  const drawingModeRef = useRef(drawingMode)
  useEffect(() => {
    strokesRef.current = strokes
    darkRef.current = dark
    amplioRef.current = amplio
    drawingModeRef.current = drawingMode
  }, [strokes, dark, amplio, drawingMode])

  /** Trazos colocados según la maqueta actual (null = hay que recalcularlos). */
  const colocadosRef = useRef<TrazoColocado[] | null>(null)
  /** Teselas vivas: índice → canvas. */
  const teselas = useRef(new Map<number, HTMLCanvasElement>())
  /** Trazos antiguos (sin ancla) que no se muestran en modo amplio. */
  const [antiguosOcultos, setAntiguosOcultos] = useState(0)

  // Cada visita empieza con el estado limpio (y se limpia al salir).
  useTemaVisit(temaId)

  /** Bloques del tema: por data-pid, su caja respecto a la capa del dibujo. */
  const cajaDe = useCallback((): ((pid: string) => Caja | null) => {
    const capa = containerRef.current
    const raiz = capa?.parentElement
    if (!capa || !raiz) return () => null
    const base = capa.getBoundingClientRect()
    const cache = new Map<string, Caja | null>()
    return (pid: string) => {
      if (cache.has(pid)) return cache.get(pid) ?? null
      const el = raiz.querySelector<HTMLElement>(`article [data-pid="${CSS.escape(pid)}"]`)
      let caja: Caja | null = null
      if (el && !el.closest('[hidden]')) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 || r.height > 0) caja = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }
      }
      cache.set(pid, caja)
      return caja
    }
  }, [])

  /** Bloque (hoja) en el que cae un punto de la capa, o el más cercano en vertical. */
  const bloqueEn = useCallback((p: Point): { pid: string; caja: Caja } | null => {
    const capa = containerRef.current
    const raiz = capa?.parentElement
    if (!capa || !raiz) return null
    const base = capa.getBoundingClientRect()
    let mejor: { pid: string; caja: Caja } | null = null
    let distancia = Infinity
    for (const el of raiz.querySelectorAll<HTMLElement>('article [data-pid]')) {
      if (el.querySelector('[data-pid]') || el.closest('[hidden]')) continue
      const pid = el.dataset.pid
      if (!pid) continue
      const r = el.getBoundingClientRect()
      const caja = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }
      if (caja.w === 0 && caja.h === 0) continue
      const dy = p.y < caja.y ? caja.y - p.y : p.y > caja.y + caja.h ? p.y - caja.y - caja.h : 0
      const dx = p.x < caja.x ? caja.x - p.x : p.x > caja.x + caja.w ? p.x - caja.x - caja.w : 0
      const d = dy * 4 + dx
      if (d < distancia) {
        distancia = d
        mejor = { pid, caja }
        if (d === 0) break
      }
    }
    return mejor
  }, [])

  const colocados = useCallback((): TrazoColocado[] => {
    if (!colocadosRef.current) {
      const { colocados: lista, antiguosOcultos: ocultos } = colocarTrazos(strokesRef.current, cajaDe(), {
        antiguosVisibles: !amplioRef.current,
      })
      colocadosRef.current = lista
      setAntiguosOcultos(ocultos)
    }
    return colocadosRef.current
  }, [cajaDe])

  const pintarTesela = useCallback(
    (indice: number, canvas: HTMLCanvasElement, ancho: number, altoTotal: number) => {
      const top = indice * TESELA
      const alto = Math.max(1, Math.min(TESELA, altoTotal - top))
      let densidad = Math.min(window.devicePixelRatio || 1, DENSIDAD_MAX)
      if (ancho * alto * densidad * densidad > AREA_MAX) densidad = Math.sqrt(AREA_MAX / (ancho * alto))
      const w = Math.max(1, Math.round(ancho * densidad))
      const h = Math.max(1, Math.round(alto * densidad))
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      canvas.style.top = `${top}px`
      canvas.style.width = `${ancho}px`
      canvas.style.height = `${alto}px`
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.setTransform(densidad, 0, 0, densidad, 0, -top * densidad)
      const abajo = top + alto
      for (const t of colocados()) {
        if (t.caja.maxY < top || t.caja.minY > abajo) continue
        pintarTrazo(ctx, t, darkRef.current)
      }
    },
    [colocados],
  )

  const liberar = useCallback((indice: number) => {
    const canvas = teselas.current.get(indice)
    if (!canvas) return
    // width = 0 libera la memoria del canvas ya (sin esperar al recolector).
    canvas.width = 0
    canvas.height = 0
    canvas.remove()
    teselas.current.delete(indice)
  }, [])

  /**
   * Pone las teselas que se ven (y una más por cada lado) y quita las demás.
   * `repintar` vuelve a pintar también las que ya estaban.
   */
  const actualizar = useCallback(
    (repintar: boolean) => {
      const capa = containerRef.current
      const caja = teselasRef.current
      if (!capa || !caja) return
      const dibujando = drawingModeRef.current
      const lista = colocados()
      const hayAlgo = dibujando || lista.length > 0
      // Fuera del modo dibujo solo hacen falta las teselas que tienen algún trazo.
      const conTrazos = (i: number) =>
        dibujando || lista.some((t) => t.caja.maxY >= i * TESELA && t.caja.minY <= (i + 1) * TESELA)
      const base = capa.getBoundingClientRect()
      const vista = getScrollContainer()?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight }
      const desde = Math.floor((vista.top - base.top) / TESELA) - 1
      const hasta = Math.floor((vista.bottom - base.top) / TESELA) + 1
      const ultima = Math.ceil(base.height / TESELA) - 1
      const quiero = new Set<number>()
      if (hayAlgo && base.width > 0) {
        for (let i = Math.max(0, desde); i <= Math.min(ultima, hasta); i++) if (conTrazos(i)) quiero.add(i)
      }
      for (const i of [...teselas.current.keys()]) if (!quiero.has(i)) liberar(i)
      for (const i of quiero) {
        let canvas = teselas.current.get(i)
        const nueva = !canvas
        if (!canvas) {
          canvas = document.createElement('canvas')
          canvas.className = 'absolute left-0'
          canvas.setAttribute('aria-hidden', 'true')
          caja.appendChild(canvas)
          teselas.current.set(i, canvas)
        }
        if (nueva || repintar) pintarTesela(i, canvas, base.width, base.height)
      }
    },
    [colocados, liberar, pintarTesela],
  )

  /** La maqueta ha cambiado (o los trazos): recolocar y repintar. */
  const repaint = useCallback(() => {
    colocadosRef.current = null
    actualizar(true)
  }, [actualizar])

  // Cambios de maqueta: tamaño del tema (ancho de columna, añadidos, imágenes,
  // fuentes) y cambios dentro del texto que no cambian el alto (mover un
  // añadido, ver el original de un truco).
  useEffect(() => {
    const capa = containerRef.current
    const raiz = capa?.parentElement
    if (!capa || !raiz) return
    let frame = 0
    const programar = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (!isDrawing.current) repaint()
      })
    }
    const ro = new ResizeObserver(programar)
    ro.observe(capa)
    const mo = new MutationObserver(programar)
    const article = raiz.querySelector('article')
    if (article) mo.observe(article, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
    return () => {
      ro.disconnect()
      mo.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [repaint])

  // Al hacer scroll se crean las teselas que entran y se liberan las que salen.
  useEffect(() => {
    const sc = getScrollContainer()
    const target: HTMLElement | Window = sc ?? window
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        actualizar(false)
      })
    }
    target.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      target.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [actualizar])

  // Repinta cuando cambian los trazos, el tema claro/oscuro, el modo o el modo dibujo
  useEffect(() => {
    repaint()
  }, [strokes, dark, amplio, drawingMode, repaint])

  // Al salir se libera todo.
  useEffect(() => {
    const vivas = teselas.current
    return () => {
      for (const c of vivas.values()) {
        c.width = 0
        c.height = 0
        c.remove()
      }
      vivas.clear()
    }
  }, [])

  // Aviso: en modo amplio no se ven los dibujos antiguos (no saben a qué párrafo van).
  useEffect(() => {
    if (!amplio || antiguosOcultos === 0) {
      toast.dismiss('dibujos-antiguos')
      return
    }
    toast('Tus dibujos antiguos de este tema se ven en modo página', {
      id: 'dibujos-antiguos',
      description: 'Se hicieron antes de que la columna pudiera cambiar de ancho; en modo amplio caerían encima de otro texto.',
      duration: 10_000,
      action: { label: 'Modo página', onClick: () => setModo('pagina') },
    })
  }, [amplio, antiguosOcultos, setModo])

  // Guardado con debounce. El tema va como argumento para que un guardado
  // pendiente nunca acabe en otro tema.
  const debouncedSave = useDebouncedCallback((id: number, toSave: Stroke[]) => {
    pendingRef.current = null
    saveStrokes(id, compactStrokes(toSave)).catch((error: unknown) =>
        toast.error('Error al guardar el dibujo', {
          id: 'drawing-save-error',
          description: errorDetail(error),
        }),
      )
  }, 2000)

  // Carga los trazos de esta visita (también si vienen vacíos)
  useEffect(() => {
    if (!canAnnotate) return
    let cancelled = false
    loadedTemaRef.current = null
    fetchStrokes(temaId)
      .then((loaded) => {
        if (cancelled) return
        // Lo que llega del servidor manda: fuera cualquier guardado programado antes.
        debouncedSave.cancel()
        pendingRef.current = null
        loadStrokes(temaId, loaded)
        loadedTemaRef.current = temaId
      })
      .catch((error: unknown) => {
        // Sin carga no se permite dibujar ni guardar: así no se pisan los trazos guardados.
        if (!cancelled) {
          toast.error('No se han podido cargar tus dibujos de este tema', {
            description: errorDetail(error),
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [temaId, canAnnotate, loadStrokes, debouncedSave])

  useEffect(() => {
    // Solo cambios del usuario (revision > 0) y con los trazos de esta visita ya cargados.
    if (!canAnnotate || strokesRevision === 0 || loadedTemaRef.current !== temaId) return
    const state = useViewerStore.getState()
    if (!state.strokesLoaded || state.temaId !== temaId) return
    pendingRef.current = { temaId, strokes: state.strokes }
    debouncedSave(temaId, state.strokes)
  }, [strokesRevision, temaId, canAnnotate, debouncedSave])

  // Al ocultar o cerrar la página se envía lo pendiente (ver unload-saver);
  // al salir del tema dentro de la web, también.
  useEffect(() => {
    const unregister = registerUnloadSave({
      priority: UNLOAD_PRIORITY.drawing,
      peek: () => {
        const pending = pendingRef.current
        if (!pending) return null
        try {
          return drawingSave(pending.temaId, compactStrokes(pending.strokes))
        } catch {
          return null // Sin sesión ya no se puede guardar.
        }
      },
      markSent: (result) => {
        pendingRef.current = null
        debouncedSave.cancel()
        void result.then((ok) => {
          if (!ok) toast.error('Error al guardar el dibujo', { id: 'drawing-save-error' })
        })
      },
    })
    return () => {
      unregister()
      debouncedSave.flush()
    }
  }, [temaId, debouncedSave])

  const canDraw = drawingMode && canAnnotate && strokesLoaded

  /** Punto del puntero en coordenadas de la capa del dibujo. */
  function getPos(e: React.PointerEvent): Point | null {
    const capa = containerRef.current
    if (!capa) return null
    const rect = capa.getBoundingClientRect()
    return { x: roundCoord(e.clientX - rect.left), y: roundCoord(e.clientY - rect.top) }
  }

  /**
   * Añade un trazo si cabe en los límites del servidor. Si no cabe, no se
   * añade, se borra su previsualización y se avisa. El trazo se guarda
   * anclado al párrafo en el que empieza (ver dibujo-anclado.ts).
   */
  function commitStroke(points: Point[]): boolean {
    if (points.length < 2) return true
    const bloque = bloqueEn(points[0])
    const stroke = anclarTrazo(
      {
        tool: activeTool,
        color: activeTool === 'pen' ? PEN_COLOR : MARKER_COLOR,
        width: activeTool === 'pen' ? 2 : 12,
        points,
      },
      bloque,
    )
    let current = useViewerStore.getState().strokes
    // En modo página los trazos antiguos están donde se dibujaron: se anclan
    // ya a su párrafo para que sigan en su sitio en cualquier ancho.
    if (!amplio && current.some(esAntiguo)) {
      current = current.map((t) => (esAntiguo(t) ? anclarTrazo(t, bloqueEn(t.points[0] ?? { x: 0, y: 0 })) : t))
    }
    const problem = drawingLimitProblem(current, stroke)
    if (problem) {
      warnDrawingLimit(problem, 'discarded')
      repaint()
      return false
    }
    setStrokes([...current, stroke])
    return true
  }

  /** Pinta el último tramo del trazo en curso en las teselas que toca. */
  function pintarTramo(a: Point, b: Point) {
    const capa = containerRef.current
    if (!capa) return
    const altoTotal = capa.getBoundingClientRect().height
    const tramo: TrazoColocado = {
      trazo: { tool: activeTool, color: PEN_COLOR, width: activeTool === 'pen' ? 2 : 12, points: [] },
      puntos: [a, b],
      caja: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    }
    const margen = 20
    for (const [i, canvas] of teselas.current) {
      const top = i * TESELA
      const abajo = Math.min(top + TESELA, altoTotal)
      if (Math.max(a.y, b.y) + margen < top || Math.min(a.y, b.y) - margen > abajo) continue
      const ctx = canvas.getContext('2d')
      if (!ctx) continue
      const densidad = canvas.width / Math.max(1, parseFloat(canvas.style.width) || canvas.width)
      ctx.setTransform(densidad, 0, 0, densidad, 0, -top * densidad)
      pintarTrazo(ctx, tramo, dark)
    }
  }

  function startDraw(e: React.PointerEvent<HTMLDivElement>) {
    if (!canDraw || (e.pointerType === 'mouse' && e.button !== 0)) return
    const pos = getPos(e)
    if (!pos) return
    const full = drawingFullProblem(useViewerStore.getState().strokes)
    if (full) {
      warnDrawingLimit(full, 'not-started')
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    isDrawing.current = true
    currentPoints.current = [pos]
  }

  function draw(e: React.PointerEvent<HTMLDivElement>) {
    if (!isDrawing.current || !canDraw) return
    const pos = getPos(e)
    if (!pos) return
    const pts = currentPoints.current
    const last = pts[pts.length - 1]
    // Simplificación: los puntos a menos de 1 px del anterior no aportan nada.
    if (last && Math.hypot(pos.x - last.x, pos.y - last.y) < 1) return
    pts.push(pos)
    if (last) pintarTramo(last, pos)

    // Sin pasarse de los límites mientras se dibuja
    const used = totalPoints(useViewerStore.getState().strokes)
    if (used + pts.length >= VIEWER_LIMITS.maxTotalPoints) {
      isDrawing.current = false
      currentPoints.current = []
      if (commitStroke(pts)) warnDrawingLimit(FULL_DRAWING_TEXT, 'cut')
      return
    }
    if (pts.length >= VIEWER_LIMITS.maxPointsPerStroke) {
      // Trazo muy largo: se guarda y se sigue con uno nuevo desde el mismo punto.
      if (commitStroke(pts)) currentPoints.current = [pos]
      else isDrawing.current = false
    }
  }

  function endDraw() {
    if (!isDrawing.current) return
    isDrawing.current = false
    commitStroke(currentPoints.current)
    currentPoints.current = []
  }

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 pointer-events-none overflow-hidden"
      // Por encima del texto (el <article> es relative) y sin capturar eventos salvo al dibujar
      style={{ zIndex: drawingMode ? 10 : 1 }}
      aria-hidden="true"
    >
      <div ref={teselasRef} className="absolute inset-0" />
      {canDraw && (
        <div
          className="absolute inset-0"
          style={{ pointerEvents: 'auto', touchAction: 'none', cursor: 'crosshair' }}
          onPointerDown={startDraw}
          onPointerMove={draw}
          onPointerUp={endDraw}
          onPointerCancel={endDraw}
          onLostPointerCapture={endDraw}
        />
      )}
    </div>
  )
}
