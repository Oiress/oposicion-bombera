'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, List, MessageSquare } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { LLAMA_EXTERIOR } from '@/components/identidad/llama'
import { cn } from '@/lib/utils'
import { useViewerStore } from '@/store/viewer-store'
import { getScrollContainer } from './progress-tracker'
import type { Annotation, TocItem } from '@/types/database'

interface SidebarTocProps {
  canAnnotate: boolean
}

/** Encabezado que se está leyendo: el último que ha pasado por arriba. */
function useEncabezadoActivo(toc: TocItem[]): string | null {
  const [activo, setActivo] = useState<string | null>(null)
  useEffect(() => {
    const container = getScrollContainer()
    if (!container || toc.length === 0) return
    let frame = 0
    const medir = () => {
      frame = 0
      const tope = container.getBoundingClientRect().top + 120
      let actual: string | null = null
      for (const item of toc) {
        const el = document.getElementById(item.id)
        if (!el) continue
        if (el.getBoundingClientRect().top <= tope) actual = item.id
        else break
      }
      setActivo(actual)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(medir)
    }
    medir()
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      container.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [toc])
  return activo
}

const PESTANA =
  'flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 font-heading text-sm font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset'

function TocContent({ canAnnotate }: { canAnnotate: boolean }) {
  const toc = useViewerStore((s) => s.toc)
  const activo = useEncabezadoActivo(toc)
  const annotations = useViewerStore((s) => s.annotations)
  const [tab, setTab] = useState<'toc' | 'notes'>('toc')

  const notes = annotations.filter((a) => a.type === 'note')

  function scrollToHeading(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  function scrollToParagraph(pid: string) {
    const el = document.querySelector(`[data-pid="${CSS.escape(pid)}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
    } else {
      // El tema se ha actualizado y ese párrafo ya no existe: la nota se
      // conserva, pero no hay adónde ir.
      toast('Ese párrafo ya no está en el tema', {
        description: 'El tema se ha actualizado. Tu nota se conserva en esta lista.',
      })
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Tab switcher */}
      <div className="flex border-b">
        <button
          type="button"
          onClick={() => setTab('toc')}
          aria-pressed={tab === 'toc'}
          className={cn(
            PESTANA,
            tab === 'toc' ? 'border-b-[3px] border-acento text-acento-texto' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <List className="h-3.5 w-3.5" />
          Índice
        </button>
        {canAnnotate && (
          <button
            type="button"
            onClick={() => setTab('notes')}
            aria-pressed={tab === 'notes'}
            className={cn(
              PESTANA,
              tab === 'notes' ? 'border-b-[3px] border-acento text-acento-texto' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Notas {notes.length > 0 && <span className="ml-0.5 text-xs">({notes.length})</span>}
          </button>
        )}
      </div>

      <ScrollArea className="flex-1">
        {tab === 'toc' ? (
          <nav className="p-3 space-y-0.5">
            {toc.length === 0 && (
              <p className="text-xs text-muted-foreground px-2 py-4">Sin índice disponible</p>
            )}
            {toc.map((item: TocItem, i: number) => {
              const esActivo = item.id === activo
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => scrollToHeading(item.id)}
                  aria-current={esActivo ? 'location' : undefined}
                  className={cn(
                    'flex w-full items-start gap-1.5 rounded-r border-l-[3px] py-1 pr-2 text-left text-sm leading-snug transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
                    item.level <= 2 ? 'font-heading font-bold text-titulo' : 'text-foreground/85',
                    esActivo ? 'border-acento bg-accent' : 'border-transparent',
                  )}
                  style={{ paddingLeft: `${Math.max(0, item.level - 2) * 14 + 6}px` }}
                >
                  {item.level <= 2 && (
                    <svg viewBox="0 0 24 24" className="mt-0.5 size-3.5 shrink-0" aria-hidden="true">
                      <path d={LLAMA_EXTERIOR} fill="var(--fuego)" />
                    </svg>
                  )}
                  <span className="line-clamp-2">{item.text}</span>
                </button>
              )
            })}
          </nav>
        ) : (
          <div className="p-3 space-y-2">
            {notes.length === 0 && (
              <p className="text-xs text-muted-foreground px-2 py-4">Sin notas todavía</p>
            )}
            {notes.map((note: Annotation) => (
              <button
                key={note.id}
                type="button"
                onClick={() => scrollToParagraph(note.paragraph_id)}
                className="w-full text-left p-2 rounded border bg-card hover:bg-muted transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                <p className="text-xs text-muted-foreground mb-0.5">
                  {new Date(note.created_at).toLocaleDateString('es-ES')}
                </p>
                <p className="text-sm line-clamp-3">{note.content}</p>
              </button>
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}

export function SidebarToc({ canAnnotate }: SidebarTocProps) {
  const [open, setOpen] = useLocalStorage('sidebar-left', true)

  // Mobile sheet
  return (
    <>
      {/* Mobile */}
      <div className="md:hidden">
        <Sheet>
          <SheetTrigger
            className="fixed bottom-4 left-4 z-30 inline-flex size-11 items-center justify-center rounded-full bg-marino text-white shadow-md outline-none hover:bg-marino/90 focus-visible:ring-4 focus-visible:ring-ring"
            aria-label={canAnnotate ? 'Abrir índice y notas' : 'Abrir índice'}
          >
            <List className="h-5 w-5" aria-hidden="true" />
          </SheetTrigger>
          <SheetContent side="left" className="w-72 p-0">
            <SheetTitle className="sr-only">{canAnnotate ? 'Índice y notas' : 'Índice'}</SheetTitle>
            <TocContent canAnnotate={canAnnotate} />
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop */}
      <aside
        aria-label="Índice del tema"
        className={`hidden md:flex flex-col flex-shrink-0 border-r bg-sidebar transition-all duration-200 overflow-hidden ${
          open ? 'w-[280px]' : 'w-0'
        }`}
      >
        <TocContent canAnnotate={canAnnotate} />
      </aside>

      {/* Toggle button */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="hidden md:flex outline-none focus-visible:ring-3 focus-visible:ring-ring absolute left-0 top-1/2 -translate-y-1/2 z-30 bg-background border border-l-0 rounded-r-md p-1 shadow-sm hover:bg-muted transition-colors"
        style={{ left: open ? '280px' : '0px' }}
        aria-label={open ? 'Cerrar índice' : 'Abrir índice'}
        aria-expanded={open}
      >
        {open ? <ChevronLeft className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>
    </>
  )
}
