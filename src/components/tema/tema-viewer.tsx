'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { errorDetail } from '@/lib/supabase/errors'
import { useTemaVisit, useViewerStore, type ViewerRole } from '@/store/viewer-store'
import { DrawingCanvas } from './drawing-canvas'
import { DrawingToolbar } from './drawing-toolbar'
import { SelectionToolbar } from './selection-toolbar'
import {
  HighlightEditor,
  textOffsetWithin,
  type HighlightEditorTarget,
} from './highlight-renderer'
import type { HighlightColor } from './highlight-colors'
import { getScrollContainer, useProgressTracker } from './progress-tracker'
import { AnnotationContext, TemaMdx, useMissingComponents } from './tema-mdx'
import type { TemaContent } from './tema-content'
import { createAnnotation, fetchAnnotations, fetchProgress, type ProgressRow } from './viewer-data'

interface TemaViewerProps {
  slug: string
  temaId: number
  titulo: string
  /** Contenido ya descargado del almacén. */
  content: TemaContent
  userRole: ViewerRole
  canAnnotate: boolean
}

interface SelectionState {
  position: { x: number; y: number }
  pid: string
  rangeStart: number
  rangeEnd: number
}

// ── Visor ─────────────────────────────────────────────────────────────────────

/** Cada tema monta un visor nuevo (estado local limpio). */
export function TemaViewer(props: TemaViewerProps) {
  return <TemaViewerInner key={`${props.slug}:${props.temaId}`} {...props} />
}

function TemaViewerInner({ temaId, titulo, content, userRole, canAnnotate }: TemaViewerProps) {
  const [selection, setSelection] = useState<SelectionState | null>(null)
  const [editing, setEditing] = useState<HighlightEditorTarget | null>(null)
  // undefined = cargando; null = sin progreso guardado (o invitado);
  // 'error' = no se pudo leer (y entonces no se guarda, para no pisarlo).
  const [progress, setProgress] = useState<ProgressRow | null | 'error' | undefined>(undefined)
  const contentRef = useRef<HTMLDivElement>(null)
  const restoredRef = useRef(false)

  const setUserRole = useViewerStore((s) => s.setUserRole)
  const setAnnotations = useViewerStore((s) => s.setAnnotations)
  const setToc = useViewerStore((s) => s.setToc)
  const setAprendido = useViewerStore((s) => s.setAprendido)
  const addAnnotation = useViewerStore((s) => s.addAnnotation)
  const setOpenNotePid = useViewerStore((s) => s.setOpenNotePid)
  const drawingMode = useViewerStore((s) => s.drawingMode)

  const isAuthenticated = userRole !== 'guest'
  const annotationContext = useMemo(() => ({ temaId, canAnnotate }), [temaId, canAnnotate])
  const missing = useMissingComponents(content.mdx.compiledSource)

  // Cada visita empieza con el estado compartido limpio (y se limpia al salir).
  useTemaVisit(temaId)
  useLayoutEffect(() => {
    setUserRole(userRole)
  }, [temaId, userRole, setUserRole])

  // Índice del tema (viene con el contenido)
  useEffect(() => {
    if (useViewerStore.getState().temaId === temaId) setToc(content.indice)
  }, [temaId, content, setToc])

  // Anotaciones
  useEffect(() => {
    if (!canAnnotate) return
    let cancelled = false
    fetchAnnotations(temaId)
      .then((annotations) => {
        if (cancelled || useViewerStore.getState().temaId !== temaId) return
        setAnnotations(annotations)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error('No se han podido cargar tus subrayados y notas', {
            description: errorDetail(error),
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [temaId, canAnnotate, setAnnotations])

  // Progreso guardado
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    fetchProgress(temaId)
      .then((p) => {
        if (cancelled) return
        setProgress(p)
        if (useViewerStore.getState().temaId === temaId) setAprendido(p?.aprendido ?? false)
      })
      .catch(() => {
        // Sin lectura no se sabe dónde iba: no se restaura ni se guarda nada.
        if (!cancelled) setProgress('error')
      })
    return () => {
      cancelled = true
    }
  }, [temaId, isAuthenticated, setAprendido])

  // "Continuando donde lo dejaste": restaura la posición en el contenedor con scroll
  useEffect(() => {
    if (restoredRef.current || progress === undefined) return
    if (
      !progress ||
      progress === 'error' ||
      progress.scroll_percent <= 5 ||
      !progress.last_paragraph_id
    ) {
      restoredRef.current = true
      return
    }

    const container = getScrollContainer()
    const pid = progress.last_paragraph_id
    const frame = requestAnimationFrame(() => {
      restoredRef.current = true
      const el = contentRef.current?.querySelector<HTMLElement>(`[data-pid="${CSS.escape(pid)}"]`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      } else if (container) {
        const max = container.scrollHeight - container.clientHeight
        container.scrollTo({ top: (max * progress.scroll_percent) / 100, behavior: 'smooth' })
      } else {
        return
      }
      toast('Continuando donde lo dejaste', {
        action: {
          label: 'Ir al inicio',
          onClick: () => {
            const c = getScrollContainer()
            if (c) c.scrollTo({ top: 0, behavior: 'smooth' })
            else window.scrollTo({ top: 0, behavior: 'smooth' })
          },
        },
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [progress])

  useProgressTracker({
    temaId,
    enabled: isAuthenticated && progress !== undefined && progress !== 'error',
  })

  // Selección de texto → barra de subrayado
  const handleSelectionEnd = useCallback(() => {
    if (!canAnnotate || drawingMode) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      setSelection(null)
      return
    }

    const range = sel.getRangeAt(0)
    const container = contentRef.current
    if (!container || !container.contains(range.commonAncestorContainer)) {
      setSelection(null)
      return
    }

    const closestBlock = (start: Node | null): HTMLElement | null => {
      for (let node = start; node && node !== container; node = node.parentNode) {
        if (node instanceof HTMLElement && node.dataset.pid) return node
      }
      return null
    }

    // Bloque anotable más cercano que contiene toda la selección. Si no lo hay
    // (p. ej. con triple clic Chrome la acaba al inicio del bloque siguiente),
    // se recorta la selección al bloque donde empieza.
    let target = range
    let pidEl = closestBlock(range.commonAncestorContainer)
    if (!pidEl) {
      pidEl = closestBlock(range.startContainer)
      if (pidEl) {
        target = range.cloneRange()
        target.setEnd(pidEl, pidEl.childNodes.length)
      }
    }
    const pid = pidEl?.dataset.pid
    if (!pidEl || !pid) {
      setSelection(null)
      return
    }

    // Offsets a partir del Range real, relativos al texto del bloque
    const rangeStart = textOffsetWithin(pidEl, target.startContainer, target.startOffset)
    const rangeEnd = textOffsetWithin(pidEl, target.endContainer, target.endOffset)
    if (rangeEnd <= rangeStart) {
      setSelection(null)
      return
    }

    const rect = target.getBoundingClientRect()
    setSelection({
      position: { x: rect.left + rect.width / 2, y: rect.top },
      pid,
      rangeStart,
      rangeEnd,
    })
  }, [canAnnotate, drawingMode])

  useEffect(() => {
    // En táctil la selección se asienta después del touchend
    const onTouchEnd = () => window.setTimeout(handleSelectionEnd, 50)
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.shiftKey || e.key === 'Shift') handleSelectionEnd()
    }
    document.addEventListener('mouseup', handleSelectionEnd)
    document.addEventListener('touchend', onTouchEnd)
    document.addEventListener('keyup', onKeyUp)
    return () => {
      document.removeEventListener('mouseup', handleSelectionEnd)
      document.removeEventListener('touchend', onTouchEnd)
      document.removeEventListener('keyup', onKeyUp)
    }
  }, [handleSelectionEnd])

  async function handleHighlight(color: HighlightColor) {
    if (!selection) return
    const { pid, rangeStart, rangeEnd } = selection
    setSelection(null)
    window.getSelection()?.removeAllRanges()

    try {
      const annotation = await createAnnotation(temaId, {
        type: 'highlight',
        paragraph_id: pid,
        color,
        range_start: rangeStart,
        range_end: rangeEnd,
      })
      if (useViewerStore.getState().temaId === temaId) addAnnotation(annotation)
    } catch (error) {
      toast.error('Error al guardar el subrayado', { description: errorDetail(error) })
    }
  }

  function handleNoteFromSelection() {
    if (!selection) return
    const { pid } = selection
    setSelection(null)
    window.getSelection()?.removeAllRanges()
    setOpenNotePid(pid)
  }

  // Clic o teclado sobre un subrayado → editor (cambiar color / borrar)
  function openHighlightEditor(target: EventTarget | null) {
    if (!canAnnotate || drawingMode || !(target instanceof Element)) return false
    // Solo los <mark> que son botón (no los de dentro de un enlace, que siguen
    // el enlace, ni los exteriores de subrayados anidados).
    const mark = target.closest<HTMLElement>('mark[data-highlight-id][role="button"]')
    if (!mark?.dataset.highlightId || !contentRef.current?.contains(mark)) return false
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed) return false
    setEditing({ id: mark.dataset.highlightId, anchor: mark })
    return true
  }

  return (
    <div className="relative">
      <DrawingToolbar />

      {missing.length > 0 && (
        <p
          role="note"
          className="mb-6 rounded-md border border-dashed border-input px-4 py-3 text-sm text-muted-foreground"
        >
          Este tema usa elementos que esta versión de la web aún no sabe mostrar (
          {missing.join(', ')}). Se muestra su texto sin el formato especial.
        </p>
      )}

      <div ref={contentRef} className="relative">
        <DrawingCanvas temaId={temaId} canAnnotate={canAnnotate} />

        <AnnotationContext.Provider value={annotationContext}>
          <article
            className={cn(
              // Estilo de lectura en globals.css (.tema-content): Poppins a 17 px
              // con interlineado 1,75 y los componentes t-* de los temas.
              'tema-content relative prose max-w-none',
              // Margen izquierdo reservado para el icono de nota (dentro del área visible)
              canAnnotate && 'pl-8',
            )}
            aria-label={`Contenido del tema: ${titulo}`}
            onClick={(e) => {
              openHighlightEditor(e.target)
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              if (openHighlightEditor(e.target)) e.preventDefault()
            }}
          >
            <TemaMdx source={content.mdx} missing={missing} />
          </article>
        </AnnotationContext.Provider>
      </div>

      {selection && (
        <SelectionToolbar
          position={selection.position}
          onHighlight={handleHighlight}
          onNote={handleNoteFromSelection}
          onClose={() => setSelection(null)}
        />
      )}

      {canAnnotate && <HighlightEditor target={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
