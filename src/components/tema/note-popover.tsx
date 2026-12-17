'use client'

import { useRef, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useViewerStore } from '@/store/viewer-store'
import { toast } from 'sonner'
import type { Annotation } from '@/types/database'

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
        const res = await fetch(`/api/annotations/${existingNote.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content }),
        })
        if (!res.ok) throw new Error('Error al guardar')
        const { annotation } = (await res.json()) as { annotation: Annotation }
        updateAnnotation(existingNote.id, annotation)
      } else {
        const res = await fetch('/api/annotations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tema_id: temaId, paragraph_id: pid, type: 'note', content }),
        })
        if (!res.ok) throw new Error('Error al guardar')
        const { annotation } = (await res.json()) as { annotation: Annotation }
        addAnnotation(annotation)
      }
      onDone()
    } catch {
      toast.error('Error al guardar la nota')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!existingNote) return
    setSaving(true)
    try {
      const res = await fetch(`/api/annotations/${existingNote.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Error al eliminar')
      removeAnnotation(existingNote.id)
      onDone()
    } catch {
      toast.error('Error al eliminar la nota')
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
        maxLength={5000}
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
