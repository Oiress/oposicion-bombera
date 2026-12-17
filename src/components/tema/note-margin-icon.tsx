'use client'

import { MessageSquare } from 'lucide-react'
import { useViewerStore } from '@/store/viewer-store'
import { NotePopover } from './note-popover'
import { ANNOTATION_UI_ATTR } from './highlight-renderer'

interface NoteMarginIconProps {
  pid: string
  temaId: number
  /**
   * Se mantiene por compatibilidad: ya no hay botón de "añadir nota" en el
   * margen, así que el icono solo sale con una nota guardada o abierta.
   */
  onlyIfNote?: boolean
}

/**
 * Icono de nota en el margen izquierdo del bloque. Se posiciona en absoluto
 * respecto al <article> (columna común para todos los bloques) y, en vertical,
 * en su posición estática: la primera línea del bloque.
 *
 * Solo aparece en los bloques que ya tienen nota (para verla o editarla) o
 * mientras se escribe una nueva. Las notas nuevas se añaden desde la barra
 * que sale al seleccionar texto («Nota»): no hay «+» en cada párrafo.
 */
export function NoteMarginIcon({ pid, temaId }: NoteMarginIconProps) {
  const existingNote = useViewerStore((s) =>
    s.annotations.find((a) => a.paragraph_id === pid && a.type === 'note'),
  )
  const open = useViewerStore((s) => s.openNotePid === pid)
  const setOpenNotePid = useViewerStore((s) => s.setOpenNotePid)

  if (!existingNote && !open) return null

  function handleOpenChange(next: boolean) {
    if (next) {
      setOpenNotePid(pid)
    } else if (useViewerStore.getState().openNotePid === pid) {
      setOpenNotePid(null)
    }
  }

  return (
    <NotePopover
      pid={pid}
      temaId={temaId}
      existingNote={existingNote}
      open={open}
      onOpenChange={handleOpenChange}
      triggerProps={{
        [ANNOTATION_UI_ATTR]: '',
        'aria-label': existingNote ? 'Ver o editar nota del párrafo' : 'Nota nueva del párrafo',
        className: `note-margin-icon absolute left-0 mt-0.5 flex size-6 items-center justify-center rounded-full
          font-sans not-italic transition-opacity duration-150 select-none
          focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring
          ${existingNote
            ? 'bg-[var(--articulo)] text-[var(--articulo-fg)]'
            : 'bg-muted text-muted-foreground'
          }`,
      } as React.ComponentProps<'button'>}
    >
      <MessageSquare className="size-3" aria-hidden="true" />
    </NotePopover>
  )
}
