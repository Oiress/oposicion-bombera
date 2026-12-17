'use client'

import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_LABELS,
  HIGHLIGHT_COLOR_MEANINGS,
  HIGHLIGHT_COLOR_ORDER,
  highlightColorTitle,
  type HighlightColor,
} from './highlight-colors'
import { MessageSquare } from 'lucide-react'

interface SelectionToolbarProps {
  position: { x: number; y: number }
  onHighlight: (color: HighlightColor) => void
  onNote: () => void
  onClose: () => void
}

export function SelectionToolbar({ position, onHighlight, onNote, onClose }: SelectionToolbarProps) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    function handleMouseDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleMouseDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleMouseDown)
    }
  }, [onClose])

  const toolbar = (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Subrayar o anotar la selección"
      className="fixed z-50 flex items-center gap-1.5 rounded-lg border border-input bg-popover p-1.5 text-popover-foreground shadow-lg"
      style={{
        // Centrada sobre la selección, sin salirse de la pantalla
        left: Math.min(Math.max(position.x, 130), window.innerWidth - 130),
        top: Math.max(position.y - 48, 8),
        transform: 'translateX(-50%)',
      }}
    >
      {HIGHLIGHT_COLOR_ORDER.map((color) => (
        <button
          key={color}
          // mousedown sin acción para no perder la selección; la acción va en click (ratón, táctil y teclado)
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onHighlight(color)}
          type="button"
          className="size-7 rounded-full border-2 border-input outline-none transition-transform hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring motion-reduce:transition-none"
          style={{ backgroundColor: HIGHLIGHT_COLORS[color] }}
          title={highlightColorTitle(color)}
          aria-label={`Subrayar en ${HIGHLIGHT_COLOR_LABELS[color]} (${HIGHLIGHT_COLOR_MEANINGS[color].toLowerCase()})`}
        />
      ))}
      <div className="w-px h-4 bg-border mx-0.5" />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onNote}
        className="flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
        aria-label="Añadir nota al párrafo"
      >
        <MessageSquare className="h-3 w-3" aria-hidden="true" />
        Nota
      </button>
    </div>
  )

  if (typeof document === 'undefined') return null
  return createPortal(toolbar, document.body)
}
