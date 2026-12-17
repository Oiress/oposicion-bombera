'use client'

import { useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { useTheme } from 'next-themes'
import { useDebouncedCallback } from 'use-debounce'
import { toast } from 'sonner'
import { useViewerStore, type DrawingTool } from '@/store/viewer-store'
import type { Stroke } from '@/types/database'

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

/** Límite aproximado de cuerpo para `fetch(..., { keepalive: true })`. */
const KEEPALIVE_MAX_BYTES = 60_000

function saveStrokes(temaId: number, strokes: Stroke[]) {
  const body = JSON.stringify({ strokes })
  return fetch(`/api/drawings/${temaId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: body.length < KEEPALIVE_MAX_BYTES,
  })
}

export function DrawingCanvas({ temaId, canAnnotate }: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const isDrawing = useRef(false)
  const currentPoints = useRef<Array<{ x: number; y: number }>>([])

  const drawingMode = useViewerStore((s) => s.drawingMode)
  const activeTool = useViewerStore((s) => s.activeTool)
  const strokes = useViewerStore((s) => s.strokes)
  const strokesLoaded = useViewerStore((s) => s.strokesLoaded)
  const strokesRevision = useViewerStore((s) => s.strokesRevision)
  const enterTema = useViewerStore((s) => s.enterTema)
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

  // Reinicia el estado del store si es otro tema (antes de pintar nada).
  useLayoutEffect(() => {
    enterTema(temaId)
  }, [temaId, enterTema])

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

  // Carga los trazos del tema (también si vienen vacíos)
  useEffect(() => {
    if (!canAnnotate) return
    let cancelled = false
    fetch(`/api/drawings/${temaId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { strokes?: Stroke[] | null }) => {
        if (cancelled) return
        loadStrokes(temaId, Array.isArray(data?.strokes) ? data.strokes : [])
      })
      .catch(() => {
        // Sin carga no se permite dibujar ni guardar: así no se pisan los trazos guardados.
        if (!cancelled) toast.error('No se han podido cargar tus dibujos de este tema')
      })
    return () => {
      cancelled = true
    }
  }, [temaId, canAnnotate, loadStrokes])

  // Guardado con debounce. El tema va como argumento para que un guardado
  // pendiente nunca acabe en otro tema.
  const debouncedSave = useDebouncedCallback((id: number, toSave: Stroke[]) => {
    saveStrokes(id, toSave)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
      })
      .catch(() => toast.error('Error al guardar el dibujo'))
  }, 2000)

  useEffect(() => {
    // Solo cambios del usuario (revision > 0) y con los trazos del tema ya cargados.
    if (!canAnnotate || strokesRevision === 0) return
    const state = useViewerStore.getState()
    if (!state.strokesLoaded || state.temaId !== temaId) return
    debouncedSave(temaId, state.strokes)
  }, [strokesRevision, temaId, canAnnotate, debouncedSave])

  // Al salir del tema (o cerrar la pestaña) se envía lo pendiente.
  useEffect(() => {
    const flush = () => debouncedSave.flush()
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [temaId, debouncedSave])

  const canDraw = drawingMode && canAnnotate && strokesLoaded

  function getPos(e: React.MouseEvent | React.TouchEvent): { x: number; y: number } | null {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if ('touches' in e) {
      const touch = e.touches[0]
      if (!touch) return null
      return { x: touch.clientX - rect.left, y: touch.clientY - rect.top }
    }
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  function startDraw(e: React.MouseEvent | React.TouchEvent) {
    if (!canDraw) return
    isDrawing.current = true
    const pos = getPos(e)
    if (pos) currentPoints.current = [pos]
  }

  function draw(e: React.MouseEvent | React.TouchEvent) {
    if (!isDrawing.current || !canDraw) return
    const canvas = canvasRef.current
    if (!canvas) return
    const pos = getPos(e)
    if (!pos) return
    currentPoints.current.push(pos)

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const pts = currentPoints.current
    if (pts.length < 2) return

    ctx.save()
    applyToolStyle(ctx, activeTool, PEN_COLOR, 2, dark)
    ctx.beginPath()
    ctx.moveTo(pts[pts.length - 2].x, pts[pts.length - 2].y)
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
    ctx.stroke()
    ctx.restore()
  }

  function endDraw() {
    if (!isDrawing.current) return
    isDrawing.current = false
    if (currentPoints.current.length > 1) {
      const newStroke: Stroke = {
        tool: activeTool,
        color: activeTool === 'pen' ? PEN_COLOR : MARKER_COLOR,
        width: activeTool === 'pen' ? 2 : 12,
        points: currentPoints.current,
      }
      setStrokes([...useViewerStore.getState().strokes, newStroke])
    }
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
