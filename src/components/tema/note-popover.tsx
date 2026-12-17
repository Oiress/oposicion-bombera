'use client'

import { useRef, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useViewerStore } from '@/store/viewer-store'
import { toast } from 'sonner'
import { VIEWER_LIMITS } from '@/lib/schemas'
import type { Annotation } from '@/types/database'
import { errorDetail, isNotFound } from '@/lib/supabase/errors'
import { createAnnotation, deleteAnnotation, updateAnnotation as saveAnnotationPatch } from './viewer-data'

interface NotePopoverProps {
  pid: string
  temaId: number
  existingNote?: Annotation
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Props del botón que abre la nota (se renderiza como <button> nativo). */
  triggerProps: React.ComponentProps<'button'>
  children: React.ReactNode
}

/** Popover de nota de un párrafo. El disparador es un <button> nativo. */
export function NotePopover({
  pid,
  temaId,
  existingNote,
  open,
  onOpenChange,
  triggerProps,
  children,
}: NotePopoverProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  return (
    <Popover open={open} onOpenChange={(next) => onOpenChange(next)}>
      <PopoverTrigger nativeButton render={<button type="button" {...triggerProps} />}>
        {children}
      </PopoverTrigger>
      <PopoverContent
        className="w-80 max-w-[calc(100vw-2rem)] p-4"
        side="right"
        align="start"
        initialFocus={textareaRef}
      >
        {/* Se monta al abrir: el borrador se reinicia con la nota guardada */}
        <NoteEditor
          pid={pid}
          temaId={temaId}
          existingNote={existingNote}
          textareaRef={textareaRef}
          onDone={() => onOpenChange(false)}
        />
      </PopoverContent>
    </Popover>
  )
}

function NoteEditor({
  pid,
  temaId,
  existingNote,
  textareaRef,
  onDone,
}: {
  pid: string
  temaId: number
  existingNote?: Annotation
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  onDone: () => void
}) {
  const [content, setContent] = useState(existingNote?.content ?? '')
  const [saving, setSaving] = useState(false)
  const addAnnotation = useViewerStore((s) => s.addAnnotation)
  const updateAnnotation = useViewerStore((s) => s.updateAnnotation)
  const removeAnnotation = useViewerStore((s) => s.removeAnnotation)

  async function handleSave() {
    if (!content.trim()) return
    setSaving(true)
    try {
      if (existingNote) {
        const annotation = await saveAnnotationPatch(existingNote.id, { content })
        updateAnnotation(existingNote.id, annotation)
      } else {
        const annotation = await createAnnotation(temaId, {
          type: 'note',
          paragraph_id: pid,
          content,
        })
        if (useViewerStore.getState().temaId === temaId) addAnnotation(annotation)
      }
      onDone()
    } catch (error) {
      if (existingNote && isNotFound(error)) {
        // Se borró desde otra sesión: se quita de la vista y se conserva el texto.
        removeAnnotation(existingNote.id)
        toast.error('Esta nota ya no existía', {
          description: 'Se había borrado desde otra sesión. Pulsa «Guardar» para crearla de nuevo.',
        })
        return
      }
      toast.error('Error al guardar la nota', { description: errorDetail(error) })
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!existingNote) return
    setSaving(true)
    try {
      // Si ya estaba borrada, no hay error: el resultado es el que se quería.
      await deleteAnnotation(existingNote.id)
      removeAnnotation(existingNote.id)
      onDone()
    } catch (error) {
      toast.error('Error al eliminar la nota', { description: errorDetail(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-foreground">
        {existingNote ? 'Editar nota' : 'Nueva nota'}
      </p>
      <Textarea
        ref={textareaRef}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Escribe tu nota aquí..."
        aria-label="Texto de la nota"
        className="min-h-[120px] resize-none"
        maxLength={VIEWER_LIMITS.noteMaxChars}
      />
      <div className="flex justify-between gap-2">
        <div className="flex gap-2">
          <Button size="sm" onClick={handleSave} disabled={saving || !content.trim()}>
            Guardar
          </Button>
          <Button size="sm" variant="ghost" onClick={onDone} disabled={saving}>
            Cancelar
          </Button>
        </div>
        {existingNote && (
          <Button size="sm" variant="destructive" onClick={handleDelete} disabled={saving}>
            Eliminar
          </Button>
        )}
      </div>
    </div>
  )
}
