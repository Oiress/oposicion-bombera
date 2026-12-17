'use client'

import { MessageSquare, Plus } from 'lucide-react'
import { useViewerStore } from '@/store/viewer-store'
import { NotePopover } from './note-popover'
import { ANNOTATION_UI_ATTR } from './highlight-renderer'

interface NoteMarginIconProps {
  pid: string
  temaId: number
  /**
   * Oculta el botón de "añadir nota" (pero no el de una nota existente ni una
   * nota abierta). Se usa en bloques que empiezan por otro bloque anotable,
   * para que los dos iconos no se superpongan.
   */
  onlyIfNote?: boolean
}

/**
 * Icono de nota en el margen izquierdo del bloque. Se posiciona en absoluto
 * respecto al <article> (columna común para todos los bloques) y, en vertical,
 * en su posición estática: la primera línea del bloque.
 */
export function NoteMarginIcon({ pid, temaId, onlyIfNote = false }: NoteMarginIconProps) {
  const existingNote = useViewerStore((s) =>
    s.annotations.find((a) => a.paragraph_id === pid && a.type === 'note'),
  )
  const open = useViewerStore((s) => s.openNotePid === pid)
  const setOpenNotePid = useViewerStore((s) => s.setOpenNotePid)

  if (onlyIfNote && !existingNote && !open) return null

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
        'aria-label': existingNote ? 'Ver o editar nota del párrafo' : 'Añadir nota al párrafo',
        className: `note-margin-icon absolute left-0 mt-0.5 flex size-6 items-center justify-center rounded-full
          font-sans not-italic transition-opacity duration-150 select-none
          focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring
          ${existingNote
            ? 'opacity-100 text-blue-600 bg-blue-50 dark:text-blue-300 dark:bg-blue-950'
            : `bg-muted text-muted-foreground hover:text-foreground
               opacity-0 group-hover/block:opacity-100 aria-expanded:opacity-100
               [@media(hover:none)]:opacity-60`
          }`,
      } as React.ComponentProps<'button'>}
    >
      {existingNote ? (
        <MessageSquare className="size-3" aria-hidden="true" />
      ) : (
        <Plus className="size-3" aria-hidden="true" />
      )}
    </NotePopover>
  )
}
