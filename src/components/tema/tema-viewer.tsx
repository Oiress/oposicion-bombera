'use client'

import {
  Children,
  createContext,
  isValidElement,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { MDXRemote, type MDXRemoteSerializeResult } from 'next-mdx-remote'
import { toast } from 'sonner'
import type { MDXComponents } from 'mdx/types'
import { PaywallOverlay } from '@/components/paywall-overlay'
import { cn } from '@/lib/utils'
import { useViewerStore, type ViewerRole } from '@/store/viewer-store'
import { DrawingCanvas } from './drawing-canvas'
import { DrawingToolbar } from './drawing-toolbar'
import { SelectionToolbar } from './selection-toolbar'
import { NoteMarginIcon } from './note-margin-icon'
import {
  HighlightEditor,
  HighlightedContent,
  textOffsetWithin,
  type HighlightEditorTarget,
} from './highlight-renderer'
import type { HighlightColor } from './highlight-colors'
import { getScrollContainer, useProgressTracker } from './progress-tracker'
import type { Annotation, TocItem } from '@/types/database'

interface ContentResponse {
  source: MDXRemoteSerializeResult
  paywalled: boolean
  titulo: string
  temaId: number
  toc: TocItem[]
}

interface ProgressResponse {
  scroll_percent: number
  last_paragraph_id: string | null
}

interface TemaViewerProps {
  slug: string
  temaId: number
  userRole: ViewerRole
  canAnnotate: boolean
}

interface SelectionState {
  position: { x: number; y: number }
  pid: string
  rangeStart: number
  rangeEnd: number
}

// ── Componentes MDX (estables: definidos fuera del render) ────────────────────

interface AnnotationContextValue {
  temaId: number
  canAnnotate: boolean
}

const AnnotationContext = createContext<AnnotationContextValue | null>(null)

type BlockProps = HTMLAttributes<HTMLElement> & { 'data-pid'?: string; children?: ReactNode }

/** ¿El primer hijo con contenido es otro bloque anotable? (p. ej. <blockquote><p>) */
function startsWithAnnotatableBlock(children: ReactNode): boolean {
  for (const child of Children.toArray(children)) {
    if (typeof child === 'string' && child.trim() === '') continue
    return isValidElement<{ 'data-pid'?: string }>(child) && !!child.props['data-pid']
  }
  return false
}

function makeAnnotatableBlock(tag: string, renderAs: ElementType = tag as ElementType) {
  const Tag = renderAs
  function AnnotatableBlock({ children, className, ...props }: BlockProps) {
    const ctx = useContext(AnnotationContext)
    const pid = props['data-pid']
    if (!pid || !ctx?.canAnnotate) {
      return (
        <Tag className={className} {...props}>
          {children}
        </Tag>
      )
    }
    return (
      <Tag className={cn('group/block', className)} {...props}>
        <NoteMarginIcon
          pid={pid}
          temaId={ctx.temaId}
          onlyIfNote={startsWithAnnotatableBlock(children)}
        />
        <HighlightedContent pid={pid}>{children}</HighlightedContent>
      </Tag>
    )
  }
  AnnotatableBlock.displayName = `AnnotatableBlock(${tag})`
  return AnnotatableBlock
}

const MDX_COMPONENTS: MDXComponents = {
  p: makeAnnotatableBlock('p'),
  // El título de la página ya es el <h1>: el h1 del MDX baja a <h2>.
  h1: makeAnnotatableBlock('h1', 'h2'),
  h2: makeAnnotatableBlock('h2'),
  h3: makeAnnotatableBlock('h3'),
  h4: makeAnnotatableBlock('h4'),
  h5: makeAnnotatableBlock('h5'),
  h6: makeAnnotatableBlock('h6'),
  li: makeAnnotatableBlock('li'),
  blockquote: makeAnnotatableBlock('blockquote'),
}

/** El MDX solo se vuelve a renderizar si cambia el contenido. */
const TemaMdx = memo(function TemaMdx({ source }: { source: MDXRemoteSerializeResult }) {
  return <MDXRemote {...source} components={MDX_COMPONENTS} />
})

// ── Visor ─────────────────────────────────────────────────────────────────────

/** Cada tema monta un visor nuevo (estado local limpio). */
export function TemaViewer(props: TemaViewerProps) {
  return <TemaViewerInner key={`${props.slug}:${props.temaId}`} {...props} />
}

function TemaViewerInner({ slug, temaId, userRole, canAnnotate }: TemaViewerProps) {
  const [data, setData] = useState<ContentResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selection, setSelection] = useState<SelectionState | null>(null)
  const [editing, setEditing] = useState<HighlightEditorTarget | null>(null)
  // undefined = cargando; null = sin progreso (o invitado)
  const [progress, setProgress] = useState<ProgressResponse | null | undefined>(undefined)
  const contentRef = useRef<HTMLDivElement>(null)
  const restoredRef = useRef(false)

  const enterTema = useViewerStore((s) => s.enterTema)
  const setUserRole = useViewerStore((s) => s.setUserRole)
  const setAnnotations = useViewerStore((s) => s.setAnnotations)
  const setToc = useViewerStore((s) => s.setToc)
  const addAnnotation = useViewerStore((s) => s.addAnnotation)
  const setOpenNotePid = useViewerStore((s) => s.setOpenNotePid)
  const drawingMode = useViewerStore((s) => s.drawingMode)

  const isAuthenticated = userRole !== 'guest'
  const annotationContext = useMemo(() => ({ temaId, canAnnotate }), [temaId, canAnnotate])

  // Reinicia el estado compartido si es otro tema, antes de pintar.
  useLayoutEffect(() => {
    enterTema(temaId)
    setUserRole(userRole)
  }, [temaId, userRole, enterTema, setUserRole])

  // Contenido
  useEffect(() => {
    let cancelled = false
    fetch(`/api/content/${slug}`)
      .then(async (res) => {
        if (cancelled) return
        if (!res.ok) {
          setError('No se pudo cargar el contenido de este tema.')
          return
        }
        const json = (await res.json()) as ContentResponse
        if (cancelled) return
        setData(json)
        if (useViewerStore.getState().temaId === temaId) setToc(json.toc ?? [])
      })
      .catch(() => {
        if (!cancelled) setError('Error de red al cargar el contenido.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [slug, temaId, setToc])

  // Anotaciones
  useEffect(() => {
    if (!canAnnotate) return
    let cancelled = false
    fetch(`/api/annotations?temaId=${temaId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { annotations?: Annotation[] } | null) => {
        if (cancelled || useViewerStore.getState().temaId !== temaId) return
        if (d?.annotations) setAnnotations(d.annotations)
      })
      .catch(() => {
        if (!cancelled) toast.error('No se han podido cargar tus subrayados y notas')
      })
    return () => {
      cancelled = true
    }
  }, [temaId, canAnnotate, setAnnotations])

  // Progreso guardado
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    fetch(`/api/progress/${temaId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p: ProgressResponse | null) => {
        if (!cancelled) setProgress(p)
      })
      .catch(() => {
        if (!cancelled) setProgress(null)
      })
    return () => {
      cancelled = true
    }
  }, [temaId, isAuthenticated])

  // "Continuando donde lo dejaste": restaura la posición en el contenedor con scroll
  useEffect(() => {
    if (restoredRef.current || !data || progress === undefined) return
    if (!progress || progress.scroll_percent <= 5 || !progress.last_paragraph_id) {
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
  }, [data, progress])

  useProgressTracker({
    temaId,
    enabled: isAuthenticated && !!data && !data.paywalled && progress !== undefined,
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

    // Bloque anotable más cercano que contiene toda la selección
    let node: Node | null = range.commonAncestorContainer
    let pidEl: HTMLElement | null = null
    while (node && node !== container) {
      if (node instanceof HTMLElement && node.dataset.pid) {
        pidEl = node
        break
      }
      node = node.parentNode
    }
    const pid = pidEl?.dataset.pid
    if (!pidEl || !pid) {
      setSelection(null)
      return
    }

    // Offsets a partir del Range real, relativos al texto del bloque
    const rangeStart = textOffsetWithin(pidEl, range.startContainer, range.startOffset)
    const rangeEnd = textOffsetWithin(pidEl, range.endContainer, range.endOffset)
    if (rangeEnd <= rangeStart) {
      setSelection(null)
      return
    }

    const rect = range.getBoundingClientRect()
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
      const res = await fetch('/api/annotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tema_id: temaId,
          paragraph_id: pid,
          type: 'highlight',
          color,
          range_start: rangeStart,
          range_end: rangeEnd,
        }),
      })
      if (!res.ok) throw new Error()
      const { annotation } = (await res.json()) as { annotation: Annotation }
      if (useViewerStore.getState().temaId === temaId) addAnnotation(annotation)
    } catch {
      toast.error('Error al guardar el subrayado')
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
    const mark = target.closest<HTMLElement>('mark[data-highlight-id]')
    if (!mark?.dataset.highlightId || !contentRef.current?.contains(mark)) return false
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed) return false
    setEditing({ id: mark.dataset.highlightId, anchor: mark })
    return true
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-4 py-8" aria-busy="true" aria-label="Cargando tema">
        <div className="h-4 bg-muted rounded w-3/4" />
        <div className="h-4 bg-muted rounded w-full" />
        <div className="h-4 bg-muted rounded w-5/6" />
        <div className="h-4 bg-muted rounded w-4/5" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="py-8 text-center text-muted-foreground" role="alert">
        {error ?? 'Contenido no disponible.'}
      </div>
    )
  }

  return (
    <div className="relative">
      <DrawingToolbar />

      <div ref={contentRef} className="relative">
        <DrawingCanvas temaId={temaId} canAnnotate={canAnnotate} />

        <AnnotationContext.Provider value={annotationContext}>
          <article
            className={cn(
              'tema-content relative prose prose-slate dark:prose-invert max-w-none font-serif',
              'prose-headings:font-sans prose-headings:font-bold',
              'prose-a:text-[hsl(15,85%,50%)] prose-a:no-underline hover:prose-a:underline',
              'prose-blockquote:border-l-[hsl(15,85%,50%)] prose-blockquote:bg-muted/50 prose-blockquote:rounded-r-lg prose-blockquote:py-0.5',
              // Margen izquierdo reservado para el icono de nota (dentro del área visible)
              canAnnotate && 'pl-8',
            )}
            aria-label={`Contenido del tema: ${data.titulo}`}
            onClick={(e) => {
              openHighlightEditor(e.target)
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              if (openHighlightEditor(e.target)) e.preventDefault()
            }}
          >
            <TemaMdx source={data.source} />
          </article>
        </AnnotationContext.Provider>

        {data.paywalled && (
          <PaywallOverlay isAuthenticated={isAuthenticated} nextPath={`/temas/${slug}`} />
        )}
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
