'use client'

import { useRef, useEffect, useCallback } from 'react'
import { useTheme } from 'next-themes'
import { useDebouncedCallback } from 'use-debounce'
import { toast } from 'sonner'
import { VIEWER_LIMITS } from '@/lib/schemas'
import { useTemaVisit, useViewerStore, type DrawingTool } from '@/store/viewer-store'
import type { Stroke } from '@/types/database'
import { errorDetail } from '@/lib/supabase/errors'
import { byteLength, registerUnloadSave, UNLOAD_PRIORITY } from './unload-saver'
import { drawingSave, fetchStrokes, saveStrokes } from './viewer-data'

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

export function DrawingCanvas({ temaId, canAnnotate }: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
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

  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme === 'dark'

  const strokesRef = useRef(strokes)
  const darkRef = useRef(dark)
  useEffect(() => {
    strokesRef.current = strokes
    darkRef.current = dark
  }, [strokes, dark])

  // Cada visita empieza con el estado limpio (y se limpia al salir).
  useTemaVisit(temaId)

  const repaint = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (const stroke of strokesRef.current) {
      if (stroke.points.length < 2) continue
      ctx.save()
      applyToolStyle(ctx, stroke.tool, stroke.color, stroke.width, darkRef.current)
      ctx.beginPath()
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y)
      for (const pt of stroke.points.slice(1)) ctx.lineTo(pt.x, pt.y)
      ctx.stroke()
      ctx.restore()
    }
  }, [])

  // Ajusta el tamaño del canvas al contenedor
  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    const observer = new ResizeObserver(() => {
      const { width, height } = container.getBoundingClientRect()
      canvas.width = Math.round(width)
      canvas.height = Math.round(height)
      repaint()
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [repaint])

  // Repinta cuando cambian los trazos o el tema claro/oscuro
  useEffect(() => {
    repaint()
  }, [strokes, dark, repaint])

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

  function getPos(e: React.MouseEvent | React.TouchEvent): Point | null {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const source = 'touches' in e ? e.touches[0] : e
    if (!source) return null
    return { x: roundCoord(source.clientX - rect.left), y: roundCoord(source.clientY - rect.top) }
  }

  /**
   * Añade un trazo si cabe en los límites del servidor. Si no cabe, no se
   * añade, se borra su previsualización y se avisa.
   */
  function commitStroke(points: Point[]): boolean {
    if (points.length < 2) return true
    const stroke: Stroke = {
      tool: activeTool,
      color: activeTool === 'pen' ? PEN_COLOR : MARKER_COLOR,
      width: activeTool === 'pen' ? 2 : 12,
      points,
    }
    const current = useViewerStore.getState().strokes
    const problem = drawingLimitProblem(current, stroke)
    if (problem) {
      warnDrawingLimit(problem, 'discarded')
      repaint()
      return false
    }
    setStrokes([...current, stroke])
    return true
  }

  function startDraw(e: React.MouseEvent | React.TouchEvent) {
    if (!canDraw) return
    const pos = getPos(e)
    if (!pos) return
    const full = drawingFullProblem(useViewerStore.getState().strokes)
    if (full) {
      warnDrawingLimit(full, 'not-started')
      return
    }
    isDrawing.current = true
    currentPoints.current = [pos]
  }

  function draw(e: React.MouseEvent | React.TouchEvent) {
    if (!isDrawing.current || !canDraw) return
    const canvas = canvasRef.current
    if (!canvas) return
    const pos = getPos(e)
    if (!pos) return
    const pts = currentPoints.current
    const last = pts[pts.length - 1]
    // Simplificación: los puntos a menos de 1 px del anterior no aportan nada.
    if (last && Math.hypot(pos.x - last.x, pos.y - last.y) < 1) return
    pts.push(pos)

    const ctx = canvas.getContext('2d')
    if (ctx && pts.length >= 2) {
      ctx.save()
      applyToolStyle(ctx, activeTool, PEN_COLOR, 2, dark)
      ctx.beginPath()
      ctx.moveTo(pts[pts.length - 2].x, pts[pts.length - 2].y)
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
      ctx.stroke()
      ctx.restore()
    }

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
      className="absolute inset-0 pointer-events-none"
      // Por encima del texto (el <article> es relative) y sin capturar eventos salvo al dibujar
      style={{ zIndex: drawingMode ? 10 : 1 }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
        style={{
          pointerEvents: canDraw ? 'auto' : 'none',
          touchAction: canDraw ? 'none' : 'auto',
          cursor: canDraw ? 'crosshair' : undefined,
        }}
        aria-hidden="true"
        onMouseDown={startDraw}
        onMouseMove={draw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={draw}
        onTouchEnd={endDraw}
      />
    </div>
  )
}
