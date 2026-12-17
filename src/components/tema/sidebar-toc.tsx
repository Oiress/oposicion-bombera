'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, List, MessageSquare, X } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { cn } from '@/lib/utils'
import { useViewerStore } from '@/store/viewer-store'
import { usePersonalizacion } from './personalizacion-store'
import { getScrollContainer } from './progress-tracker'
import { RanuraRepaso } from './ranura-repaso'
import type { Annotation, TocItem } from '@/types/database'

interface SidebarTocProps {
  temaId: number
  canAnnotate: boolean
  /**
   * Modo amplio: en escritorio el índice no ocupa columna; se abre como un
   * panel encima del texto, dentro del visor (no desde el borde de la ventana).
   */
  amplio?: boolean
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

function TocContent({
  temaId,
  canAnnotate,
  onNavegar,
}: {
  temaId: number
  canAnnotate: boolean
  /** Tras saltar a un apartado (para cerrar el cajón). */
  onNavegar?: () => void
}) {
  const toc = useViewerStore((s) => s.toc)
  const activo = useEncabezadoActivo(toc)
  const annotations = useViewerStore((s) => s.annotations)
  const [tab, setTab] = useState<'toc' | 'notes'>('toc')

  const notes = annotations.filter((a) => a.type === 'note')

  function scrollToHeading(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
    onNavegar?.()
  }

  function scrollToParagraph(pid: string) {
    const el = document.querySelector(`[data-pid="${CSS.escape(pid)}"]`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
      onNavegar?.()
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
      {/* Tab switcher (en el cajón móvil deja sitio a la X de cerrar) */}
      <div className="flex border-b in-data-[slot=sheet-content]:pr-10">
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

      <ScrollArea className="flex-1 min-h-0">
        {tab === 'toc' ? (
          <nav className="p-3 space-y-0.5" aria-label="Apartados del tema">
            {toc.length === 0 && (
              <p className="text-xs text-muted-foreground px-2 py-4">Sin índice disponible</p>
            )}
            {toc.map((item: TocItem, i: number) => {
              const esActivo = item.id === activo
              return (
                // Fila: el enlace al apartado y, a la derecha, la ranura del
                // botón del taller del repaso (ver ranura-repaso.tsx).
                <div key={i} className="toc-fila group/toc flex items-start gap-1">
                  <button
                    type="button"
                    onClick={() => scrollToHeading(item.id)}
                    aria-current={esActivo ? 'location' : undefined}
                    className={cn(
                      'flex min-w-0 flex-1 items-start rounded-r border-l-[3px] py-1 pr-2 text-left text-sm leading-snug transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
                      item.level <= 2 ? 'font-heading font-bold text-titulo' : 'text-foreground/85',
                      // Apartado activo: indicador neutro (barra y fondo grises), sin color de marca.
                      esActivo ? 'border-foreground/55 bg-muted text-foreground' : 'border-transparent',
                    )}
                    style={{ paddingLeft: `${Math.max(0, item.level - 2) * 14 + 8}px` }}
                  >
                    <span className="line-clamp-2">{item.text}</span>
                  </button>
                  <RanuraRepaso
                    temaId={temaId}
                    ancla={item.id}
                    titulo={item.text}
                    nivel={item.level}
                    orden={i}
                    variante="indice"
                  />
                </div>
              )
            })}
          </nav>
        ) : (
          <div className="p-3 space-y-2">
            {notes.length === 0 && (
              <p className="text-xs text-muted-foreground px-2 py-4">
                Sin notas todavía. Selecciona un texto y pulsa «Nota» para añadir una.
              </p>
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

/** Panel encima del texto, dentro del visor (modo amplio en escritorio). */
export function PanelSuperpuesto({
  lado,
  titulo,
  abierto,
  onCerrar,
  ancho,
  children,
}: {
  lado: 'izquierda' | 'derecha'
  titulo: string
  abierto: boolean
  onCerrar: () => void
  ancho: number
  children: React.ReactNode
}) {
  useEffect(() => {
    if (!abierto) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [abierto, onCerrar])

  if (!abierto) return null
  return (
    <>
      <div className="absolute inset-0 z-30 hidden bg-black/15 md:block" aria-hidden="true" onClick={onCerrar} />
      <aside
        aria-label={titulo}
        className={cn(
          'absolute inset-y-0 z-40 hidden flex-col bg-sidebar shadow-xl md:flex',
          lado === 'izquierda' ? 'left-0 border-r' : 'right-0 border-l bg-background',
        )}
        style={{ width: `min(${ancho}px, 85%)` }}
      >
        <button
          type="button"
          onClick={onCerrar}
          className={cn(
            'absolute top-1.5 z-10 rounded p-1 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring',
            lado === 'izquierda' ? 'right-1.5' : 'left-1.5',
          )}
          aria-label={`Cerrar ${titulo.toLowerCase()}`}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <div className={cn('flex h-full min-h-0 flex-col', lado === 'izquierda' ? 'pr-8' : 'pl-8')}>{children}</div>
      </aside>
    </>
  )
}

export function SidebarToc({ temaId, canAnnotate, amplio = false }: SidebarTocProps) {
  const [open, setOpen] = useLocalStorage('sidebar-left', true)
  const panel = usePersonalizacion((s) => s.panel)
  const setPanel = usePersonalizacion((s) => s.setPanel)
  const [movilAbierto, setMovilAbierto] = useState(false)
  const cerrar = () => setPanel(null)
  const titulo = canAnnotate ? 'Índice y notas' : 'Índice'

  return (
    <>
      {/* Móvil: cajón lateral con botón flotante (encima de la barra «Añadir») */}
      <div className="md:hidden">
        <Sheet open={movilAbierto} onOpenChange={setMovilAbierto}>
          <SheetTrigger
            className="fixed bottom-[4.75rem] left-3 z-30 inline-flex size-11 items-center justify-center rounded-full bg-marino text-white shadow-md outline-none hover:bg-marino/90 focus-visible:ring-4 focus-visible:ring-ring"
            aria-label={canAnnotate ? 'Abrir índice y notas' : 'Abrir índice'}
          >
            <List className="h-5 w-5" aria-hidden="true" />
          </SheetTrigger>
          <SheetContent side="left" className="w-80 max-w-[88vw] p-0">
            <SheetTitle className="sr-only">{titulo}</SheetTitle>
            <TocContent temaId={temaId} canAnnotate={canAnnotate} onNavegar={() => setMovilAbierto(false)} />
          </SheetContent>
        </Sheet>
      </div>

      {amplio ? (
        // Escritorio, modo amplio: panel plegado; se abre desde la barra del visor.
        <PanelSuperpuesto lado="izquierda" titulo={titulo} abierto={panel === 'indice'} onCerrar={cerrar} ancho={320}>
          <TocContent temaId={temaId} canAnnotate={canAnnotate} onNavegar={cerrar} />
        </PanelSuperpuesto>
      ) : (
        <>
          {/* Escritorio, modo página */}
          <aside
            aria-label="Índice del tema"
            className={`hidden md:flex flex-col flex-shrink-0 border-r bg-sidebar transition-all duration-200 overflow-hidden ${
              open ? 'w-[280px]' : 'w-0'
            }`}
          >
            <TocContent temaId={temaId} canAnnotate={canAnnotate} />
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
      )}
    </>
  )
}
