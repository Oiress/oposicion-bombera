'use client'

import { useState } from 'react'
import { Pencil, Highlighter, Eraser, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useViewerStore } from '@/store/viewer-store'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/**
 * Herramientas de dibujo. Va dentro de la barra «Añadir» del visor (que es la
 * que queda fija), así que aquí no lleva posición propia.
 */
export function DrawingToolbar({ compacta = false }: { compacta?: boolean }) {
  const drawingMode = useViewerStore((s) => s.drawingMode)
  const setDrawingMode = useViewerStore((s) => s.setDrawingMode)
  const activeTool = useViewerStore((s) => s.activeTool)
  const setActiveTool = useViewerStore((s) => s.setActiveTool)
  const setStrokes = useViewerStore((s) => s.setStrokes)
  const strokesLoaded = useViewerStore((s) => s.strokesLoaded)
  const hasStrokes = useViewerStore((s) => s.strokes.length > 0)
  const [confirmClear, setConfirmClear] = useState(false)

  if (!drawingMode) return null

  function clearDrawing() {
    setStrokes([])
    setConfirmClear(false)
  }

  const tools = [
    { id: 'pen' as const, label: 'Lápiz', icon: Pencil },
    { id: 'marker' as const, label: 'Marcador', icon: Highlighter },
    { id: 'eraser' as const, label: 'Goma', icon: Eraser },
  ]

  return (
    <>
      <div
        role="toolbar"
        aria-label="Herramientas de dibujo"
        className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2"
      >
        {tools.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            variant={activeTool === id ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTool(id)}
            aria-pressed={activeTool === id}
            className="gap-1.5"
            aria-label={compacta ? label : undefined}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span className={compacta ? 'sr-only sm:not-sr-only' : undefined}>{label}</span>
          </Button>
        ))}
        <div className="w-px h-5 bg-border mx-0.5" aria-hidden="true" />
        <Button
          variant="outline"
          size="sm"
          onClick={() => setConfirmClear(true)}
          disabled={!strokesLoaded || !hasStrokes}
          className="gap-1.5 text-destructive hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span className={compacta ? 'sr-only sm:not-sr-only' : undefined}>Limpiar dibujo</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setDrawingMode(false)}
          className="gap-1.5"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {compacta ? 'Salir' : 'Salir del modo dibujo'}
        </Button>
      </div>

      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Limpiar dibujo</DialogTitle>
            <DialogDescription>
              Se eliminarán todos los trazos de este tema. Esta acción no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClear(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={clearDrawing}>Limpiar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
