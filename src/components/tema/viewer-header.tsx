'use client'

import Link from 'next/link'
import { ArrowLeft, PenLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useViewerStore } from '@/store/viewer-store'

interface ViewerHeaderProps {
  titulo: string
  canAnnotate: boolean
}

export function ViewerHeader({ titulo, canAnnotate }: ViewerHeaderProps) {
  const drawingMode = useViewerStore((s) => s.drawingMode)
  const setDrawingMode = useViewerStore((s) => s.setDrawingMode)

  return (
    <div className="mb-8 flex items-center gap-4">
      <Button
        variant="ghost"
        size="icon"
        nativeButton={false}
        render={<Link href="/temas" />}
        aria-label="Volver al listado de temas"
      >
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
      </Button>
      <h1 className="flex-1 text-2xl font-bold leading-snug font-sans">{titulo}</h1>
      {canAnnotate && (
        <Button
          variant={drawingMode ? 'default' : 'outline'}
          size="sm"
          onClick={() => setDrawingMode(!drawingMode)}
          aria-pressed={drawingMode}
          className="gap-1.5 shrink-0"
        >
          <PenLine className="h-4 w-4" aria-hidden="true" />
          {drawingMode ? 'Salir modo dibujo' : 'Modo dibujo'}
        </Button>
      )}
    </div>
  )
}
