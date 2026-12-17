'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react'
import { useDebouncedCallback } from 'use-debounce'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useViewerStore } from '@/store/viewer-store'

const MAX_LENGTH = 10000

type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'load-error'

const STATUS_TEXT: Record<SaveStatus, string> = {
  idle: '',
  pending: 'Cambios sin guardar…',
  saving: 'Guardando…',
  saved: 'Guardado ✓',
  error: 'Error al guardar',
  'load-error': 'No se ha podido cargar tu resumen',
}

interface SidebarSummaryProps {
  temaId: number
  canAnnotate: boolean
  /**
   * Si hay sesión. Opcional: si no se pasa, se usa el rol que fija el visor
   * en el store.
   */
  isAuthenticated?: boolean
}

export function SidebarSummary({ temaId, canAnnotate, isAuthenticated }: SidebarSummaryProps) {
  const [open, setOpen] = useLocalStorage('sidebar-right', true)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const saveSeq = useRef(0)

  const enterTema = useViewerStore((s) => s.enterTema)
  const loadSummary = useViewerStore((s) => s.loadSummary)
  const summaryRevision = useViewerStore((s) => s.summaryRevision)
  const storeRole = useViewerStore((s) => s.userRole)
  const authenticated = isAuthenticated ?? storeRole !== 'guest'

  // Reinicia el estado si es otro tema (antes de pintar)
  useLayoutEffect(() => {
    enterTema(temaId)
  }, [temaId, enterTema])

  // Carga el resumen del tema actual
  useEffect(() => {
    if (!canAnnotate) return
    let cancelled = false
    fetch(`/api/summaries/${temaId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { content?: string | null }) => {
        if (cancelled) return
        loadSummary(temaId, data?.content ?? '')
        setStatus('idle')
      })
      .catch(() => {
        // Sin carga no se edita ni se guarda: así no se pisa el resumen guardado.
        if (!cancelled) setStatus('load-error')
      })
    return () => {
      cancelled = true
    }
  }, [temaId, canAnnotate, loadSummary])

  // Guardado con debounce; el tema va como argumento para no guardar en otro.
  const debouncedSave = useDebouncedCallback((id: number, content: string) => {
    const seq = ++saveSeq.current
    setStatus('saving')
    fetch(`/api/summaries/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
      keepalive: content.length < 30_000,
    })
      .then((r) => {
        if (seq === saveSeq.current) setStatus(r.ok ? 'saved' : 'error')
      })
      .catch(() => {
        if (seq === saveSeq.current) setStatus('error')
      })
  }, 1000)

  useEffect(() => {
    // Solo ediciones del usuario y con el resumen del tema actual ya cargado
    if (!canAnnotate || summaryRevision === 0) return
    const state = useViewerStore.getState()
    if (!state.summaryLoaded || state.temaId !== temaId) return
    debouncedSave(temaId, state.summary)
  }, [summaryRevision, temaId, canAnnotate, debouncedSave])

  // Al salir del tema o cerrar la pestaña se envía lo pendiente
  useEffect(() => {
    const flush = () => debouncedSave.flush()
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [temaId, debouncedSave])

  const panel = (
    <SummaryPanel
      canAnnotate={canAnnotate}
      isAuthenticated={authenticated}
      status={status}
      onEdit={() => setStatus('pending')}
    />
  )

  return (
    <>
      {/* Móvil: botón flotante que abre el resumen en un panel lateral */}
      <div className="md:hidden">
        <Sheet>
          <SheetTrigger
            className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 rounded-md border bg-background px-3 py-2 text-sm shadow-md hover:bg-muted"
            aria-label="Abrir mi resumen"
          >
            <NotebookPen className="h-4 w-4" aria-hidden="true" />
            Resumen
          </SheetTrigger>
          <SheetContent side="right" className="w-[90vw] max-w-sm p-0">
            <SheetTitle className="sr-only">Mi resumen</SheetTitle>
            {panel}
          </SheetContent>
        </Sheet>
      </div>

      {/* Escritorio */}
      <aside
        aria-label="Mi resumen"
        className={`hidden md:flex flex-col flex-shrink-0 border-l bg-background transition-all duration-200 overflow-hidden ${
          open ? 'w-[320px]' : 'w-0'
        }`}
      >
        {open && panel}
      </aside>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="hidden md:block absolute top-1/2 -translate-y-1/2 z-30 bg-background border border-r-0 rounded-l-md p-1 shadow-sm hover:bg-muted transition-colors"
        style={{ right: open ? '320px' : '0px' }}
        aria-label={open ? 'Cerrar resumen' : 'Abrir resumen'}
        aria-expanded={open}
      >
        {open ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
      </button>
    </>
  )
}

function SummaryPanel({
  canAnnotate,
  isAuthenticated,
  status,
  onEdit,
}: {
  canAnnotate: boolean
  isAuthenticated: boolean
  status: SaveStatus
  onEdit: () => void
}) {
  const summary = useViewerStore((s) => s.summary)
  const summaryLoaded = useViewerStore((s) => s.summaryLoaded)
  const setSummary = useViewerStore((s) => s.setSummary)
  const pathname = usePathname()
  const next = encodeURIComponent(pathname ?? '/temas')

  return (
    <div className="flex h-full flex-col space-y-3 p-4">
      <div className="flex border-b">
        <span className="border-b-2 border-primary px-3 py-2 text-sm font-medium text-primary">
          Mi resumen
        </span>
        <button
          type="button"
          disabled
          className="cursor-not-allowed px-3 py-2 text-sm text-muted-foreground opacity-60"
          title="Disponible próximamente"
        >
          Chat IA
        </button>
      </div>

      {!canAnnotate ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center text-muted-foreground">
          {isAuthenticated ? (
            <p className="text-sm">
              El resumen propio está disponible en los temas incluidos en tu plan. La suscripción
              premium estará disponible próximamente.
            </p>
          ) : (
            <>
              <p className="text-sm">
                Inicia sesión o crea una cuenta gratuita para escribir tu propio resumen del tema.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" nativeButton={false} render={<Link href={`/login?next=${next}`} />}>
                  Iniciar sesión
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={`/register?next=${next}`} />}
                >
                  Crear cuenta
                </Button>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          <Textarea
            value={summary}
            onChange={(e) => {
              setSummary(e.target.value)
              onEdit()
            }}
            disabled={!summaryLoaded}
            placeholder={summaryLoaded ? 'Escribe tu resumen de este tema...' : 'Cargando tu resumen…'}
            aria-label="Mi resumen del tema"
            className="flex-1 resize-none"
            style={{ minHeight: '300px', maxHeight: '1000px', whiteSpace: 'pre-wrap' }}
            maxLength={MAX_LENGTH}
          />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {summary.length}/{MAX_LENGTH}
            </span>
            <span
              role="status"
              className={status === 'error' || status === 'load-error' ? 'text-destructive' : ''}
            >
              {STATUS_TEXT[status]}
            </span>
          </div>
        </>
      )}
    </div>
  )
}
