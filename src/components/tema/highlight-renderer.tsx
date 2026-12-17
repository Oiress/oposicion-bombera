'use client'

import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  useMemo,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Popover as PopoverPrimitive } from '@base-ui/react/popover'
import { useShallow } from 'zustand/react/shallow'
import { toast } from 'sonner'
import { X } from 'lucide-react'
import { useViewerStore } from '@/store/viewer-store'
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_LABELS,
  HIGHLIGHT_COLOR_ORDER,
  type HighlightColor,
} from './highlight-colors'
import type { Annotation } from '@/types/database'
import { errorDetail, isNotFound, jsonOrThrow, readApiError } from './api-error'

/*
 * Subrayados con solapamiento por "mezcla óptica".
 *
 * Los offsets (range_start/range_end) son posiciones en el texto del bloque
 * anotable (equivalente a su `textContent`, sin la interfaz de anotación).
 * En vez de sustituir el bloque por texto plano, se recorre el árbol React de
 * sus hijos y solo se envuelven los tramos de texto afectados en <mark>
 * anidados (el subrayado más antiguo fuera, el más reciente dentro). Así se
 * conservan negritas, enlaces, viñetas y el propio elemento de bloque.
 *
 * Interacción: en cada tramo solo el <mark> más interno es un botón (abre el
 * editor). Nunca hay botones anidados ni botones dentro de enlaces:
 * - dentro de un <a> los <mark> son solo visuales (el clic sigue el enlace);
 * - si un bloque anotable está dentro de otro (p. ej. <li><p>) y los dos
 *   tienen subrayado en el mismo tramo, el <mark> del bloque exterior deja de
 *   ser botón en ese tramo y manda el del interior.
 */

/** Elementos interactivos: dentro de ellos los <mark> no pueden ser botones. */
const INTERACTIVE_TAGS = new Set(['a', 'button'])

/** Props que hacen de un <mark> un botón (ver `renderMarks`). */
const MARK_BUTTON_PROPS = {
  role: 'button',
  tabIndex: 0,
  'aria-haspopup': 'dialog' as const,
  title: 'Editar subrayado',
}

const MARK_PLAIN_PROPS = {
  role: undefined,
  tabIndex: undefined,
  'aria-haspopup': undefined,
  title: undefined,
}

/** Elementos cuyo texto cuenta para los offsets pero que no se pueden envolver en <mark>. */
const NO_WRAP_TAGS = new Set(['svg', 'math', 'script', 'style', 'textarea', 'select', 'option'])

/** Atributo que marca la interfaz de anotación dentro de un bloque (se ignora al medir texto). */
export const ANNOTATION_UI_ATTR = 'data-annotation-ui'

type ValidHighlight = Annotation & { range_start: number; range_end: number }

interface WalkState {
  offset: number
  boundaries: number[]
  highlights: ValidHighlight[]
  /** Dentro de un enlace u otro elemento interactivo. */
  inInteractive: boolean
  /** <mark> con rol de botón creados hasta ahora. */
  buttons: number
}

type ElementWithChildren = ReactElement<{ children?: ReactNode }>

function textLength(node: ReactNode): number {
  if (typeof node === 'string') return node.length
  if (typeof node === 'number' || typeof node === 'bigint') return String(node).length
  if (Array.isArray(node)) return node.reduce<number>((n, c) => n + textLength(c as ReactNode), 0)
  if (isValidElement(node)) return textLength((node as ElementWithChildren).props.children)
  return 0
}

function renderMarks(text: string, active: ValidHighlight[], state: WalkState): ReactNode {
  let node: ReactNode = text
  for (let d = active.length - 1; d >= 0; d--) {
    const h = active[d]
    const color = (h.color ?? 'yellow') as HighlightColor
    // Solo el <mark> más interno (subrayado más reciente) es interactivo, y
    // nunca dentro de un enlace.
    const isButton = d === active.length - 1 && !state.inInteractive
    if (isButton) state.buttons++
    node = (
      <mark
        data-highlight-id={h.id}
        data-highlight-color={color}
        className="highlight-mark"
        style={{ backgroundColor: HIGHLIGHT_COLORS[color] }}
        {...(isButton ? MARK_BUTTON_PROPS : {})}
      >
        {node}
      </mark>
    )
  }
  return node
}

function wrapText(text: string, state: WalkState): ReactNode {
  const start = state.offset
  const end = start + text.length
  state.offset = end
  if (!text) return text

  const cuts = [start, ...state.boundaries.filter((b) => b > start && b < end), end]
  const out: ReactNode[] = []
  let changed = false
  for (let i = 0; i < cuts.length - 1; i++) {
    const from = cuts[i]
    const to = cuts[i + 1]
    const slice = text.slice(from - start, to - start)
    const active = state.highlights.filter((h) => h.range_start <= from && h.range_end >= to)
    if (active.length === 0) {
      out.push(slice)
    } else {
      changed = true
      out.push(<Fragment key={from}>{renderMarks(slice, active, state)}</Fragment>)
    }
  }
  if (!changed) return text
  return <>{out}</>
}

function walk(children: ReactNode, state: WalkState): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') return wrapText(child, state)
    if (typeof child === 'number' || typeof child === 'bigint') return wrapText(String(child), state)
    if (!isValidElement(child)) return child

    const el = child as ElementWithChildren
    if (el.props.children === undefined) return el
    if (typeof el.type === 'string' && NO_WRAP_TAGS.has(el.type)) {
      state.offset += textLength(el.props.children)
      return el
    }

    const isInteractive = typeof el.type === 'string' && INTERACTIVE_TAGS.has(el.type)
    const wasInInteractive = state.inInteractive
    if (isInteractive) state.inInteractive = true
    const buttonsBefore = state.buttons
    const children = walk(el.props.children, state)
    state.inInteractive = wasInInteractive

    // <mark> de un bloque exterior que ahora contiene botones de este bloque:
    // deja de ser botón para no anidarlos.
    const isOuterMark =
      el.type === 'mark' && !!(el.props as Record<string, unknown>)['data-highlight-id']
    if (isOuterMark && state.buttons > buttonsBefore) {
      return cloneElement(el, MARK_PLAIN_PROPS as Partial<{ children?: ReactNode }>, children)
    }
    return cloneElement(el, undefined, children)
  })
}

function sortByCreation(a: Annotation, b: Annotation) {
  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
}

/**
 * Devuelve `children` con los subrayados del párrafo `pid` aplicados. Sin
 * subrayados el árbol queda igual (pero pasa por el mismo recorrido, para que
 * las claves de React no cambien al añadir el primero).
 */
export function HighlightedContent({ pid, children }: { pid: string; children: ReactNode }) {
  const highlights = useViewerStore(
    useShallow((s) =>
      s.annotations.filter((a) => a.paragraph_id === pid && a.type === 'highlight'),
    ),
  )

  const content = useMemo(() => {
    const valid = highlights
      .filter(
        (h): h is ValidHighlight =>
          h.range_start !== null && h.range_end !== null && h.range_end > h.range_start,
      )
      .sort(sortByCreation)
    const boundaries = [...new Set(valid.flatMap((h) => [h.range_start, h.range_end]))].sort(
      (a, b) => a - b,
    )
    return walk(children, {
      offset: 0,
      boundaries,
      highlights: valid,
      inInteractive: false,
      buttons: 0,
    })
  }, [children, highlights])

  return <>{content}</>
}

// ── Offsets a partir de la selección ─────────────────────────────────────────

function isAnnotationUi(node: Node, root: HTMLElement): boolean {
  const el = node instanceof Element ? node : node.parentElement
  const ui = el?.closest(`[${ANNOTATION_UI_ATTR}]`)
  return !!ui && root.contains(ui)
}

/**
 * Convierte un punto del DOM (contenedor + offset, como en un Range) en un
 * offset de carácter dentro del texto de `root`, ignorando la interfaz de
 * anotación. Misma semántica que `root.textContent`.
 */
export function textOffsetWithin(root: HTMLElement, container: Node, offset: number): number {
  // Rango desde el inicio del bloque hasta el punto
  const before = document.createRange()
  before.selectNodeContents(root)
  before.setEnd(container, offset)

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      isAnnotationUi(n, root) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  })

  let total = 0
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text
    if (text === container) return total + Math.min(offset, text.length)
    // Nodo entero antes del punto: suma; si no, ya se ha pasado el punto.
    if (before.comparePoint(text, text.length) !== 0) break
    total += text.length
  }
  return total
}

// ── Editor de subrayado (cambiar color / borrar) ──────────────────────────────

export interface HighlightEditorTarget {
  id: string
  anchor: HTMLElement
}

export function HighlightEditor({
  target,
  onClose,
}: {
  target: HighlightEditorTarget | null
  onClose: () => void
}) {
  const highlight = useViewerStore((s) =>
    target ? s.annotations.find((a) => a.id === target.id) : undefined,
  )
  const updateAnnotation = useViewerStore((s) => s.updateAnnotation)
  const removeAnnotation = useViewerStore((s) => s.removeAnnotation)

  async function handleColorChange(color: HighlightColor) {
    if (!highlight) return
    const id = highlight.id
    onClose()
    try {
      const res = await fetch(`/api/annotations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ color }),
      })
      const data = await jsonOrThrow<{ annotation?: Annotation }>(res)
      updateAnnotation(id, data.annotation ?? { color })
    } catch (error) {
      if (isNotFound(error)) {
        // Ya no existe (borrado desde otro dispositivo): se quita de la vista.
        removeAnnotation(id)
        toast.error('Este subrayado ya no existe', {
          description: 'Se había borrado desde otra sesión.',
        })
        return
      }
      toast.error('Error al cambiar el color', { description: errorDetail(error) })
    }
  }

  async function handleDelete() {
    if (!highlight) return
    const id = highlight.id
    onClose()
    try {
      const res = await fetch(`/api/annotations/${id}`, { method: 'DELETE' })
      if (!res.ok) throw await readApiError(res)
      removeAnnotation(id)
    } catch (error) {
      // Un 404 es que ya estaba borrado: el resultado es el que se quería.
      if (isNotFound(error)) {
        removeAnnotation(id)
        return
      }
      toast.error('Error al eliminar el subrayado', { description: errorDetail(error) })
    }
  }

  const open = !!target && !!highlight && target.anchor.isConnected

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          anchor={target?.anchor ?? null}
          side="top"
          align="start"
          sideOffset={6}
          className="isolate z-50"
        >
          <PopoverPrimitive.Popup
            aria-label="Editar subrayado"
            finalFocus={target ? { current: target.anchor } : true}
            className="z-50 flex items-center gap-1 rounded-lg bg-popover p-1.5 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden"
          >
            {HIGHLIGHT_COLOR_ORDER.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => void handleColorChange(c)}
                className="size-6 rounded-full border border-border transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground/60"
                style={{ backgroundColor: HIGHLIGHT_COLORS[c] }}
                aria-label={`Cambiar a ${HIGHLIGHT_COLOR_LABELS[c]}`}
                aria-pressed={highlight?.color === c}
              />
            ))}
            <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="flex size-6 items-center justify-center rounded text-destructive hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Eliminar subrayado"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
