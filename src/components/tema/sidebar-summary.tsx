'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react'
import { useDebouncedCallback } from 'use-debounce'
import { toast } from 'sonner'
import { Textarea } from '@/components/ui/textarea'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { VIEWER_LIMITS } from '@/lib/schemas'
import { useTemaVisit, useViewerStore } from '@/store/viewer-store'
import { errorDetail } from '@/lib/supabase/errors'
import { registerUnloadSave, UNLOAD_PRIORITY } from './unload-saver'
import { usePersonalizacion } from './personalizacion-store'
import { PanelSuperpuesto } from './sidebar-toc'
import { fetchSummary, saveSummary, summarySave } from './viewer-data'

const MAX_LENGTH = VIEWER_LIMITS.summaryMaxChars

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
  /** Modo amplio: en escritorio el resumen va plegado y se abre encima del texto. */
  amplio?: boolean
}

interface PendingSummary {
  temaId: number
  content: string
}

export function SidebarSummary({ temaId, canAnnotate, isAuthenticated, amplio = false }: SidebarSummaryProps) {
  const panelAbierto = usePersonalizacion((s) => s.panel === 'resumen')
  const setPanel = usePersonalizacion((s) => s.setPanel)
  const [open, setOpen] = useLocalStorage('sidebar-right', true)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const [statusDetail, setStatusDetail] = useState<string | null>(null)
  const saveSeq = useRef(0)
  /** Lo que el usuario ha cambiado en esta visita y aún no se ha enviado. */
  const pendingRef = useRef<PendingSummary | null>(null)
  /** Tema cuyo resumen ha cargado ESTA visita (null = aún no). */
  const loadedTemaRef = useRef<number | null>(null)

  const loadSummary = useViewerStore((s) => s.loadSummary)
  const summaryRevision = useViewerStore((s) => s.summaryRevision)
  const storeRole = useViewerStore((s) => s.userRole)
  const authenticated = isAuthenticated ?? storeRole !== 'guest'

  // Cada visita empieza con el estado limpio (y se limpia al salir).
  useTemaVisit(temaId)

  /** Actualiza el estado solo si `seq` es el último guardado lanzado. */
  const reportStatus = useCallback((seq: number, next: SaveStatus, detail: string | null = null) => {
    if (seq !== saveSeq.current) return
    setStatus(next)
    setStatusDetail(detail)
  }, [])

  // Guardado con debounce; el tema va como argumento para no guardar en otro.
  const debouncedSave = useDebouncedCallback((id: number, content: string) => {
    pendingRef.current = null
    const seq = ++saveSeq.current
    reportStatus(seq, 'saving')
    saveSummary(id, content)
      .then(() => reportStatus(seq, 'saved'))
      .catch((error: unknown) => {
        const detail = errorDetail(error)
        reportStatus(seq, 'error', detail)
        toast.error('No se ha podido guardar tu resumen', { description: detail })
      })
  }, 1000)

  // Carga el resumen de esta visita
  useEffect(() => {
    if (!canAnnotate) return
    let cancelled = false
    loadedTemaRef.current = null
    fetchSummary(temaId)
      .then((content) => {
        if (cancelled) return
        // Lo que llega del servidor manda: fuera cualquier guardado programado antes.
        debouncedSave.cancel()
        pendingRef.current = null
        loadSummary(temaId, content)
        loadedTemaRef.current = temaId
        setStatus('idle')
        setStatusDetail(null)
      })
      .catch((error: unknown) => {
        // Sin carga no se edita ni se guarda: así no se pisa el resumen guardado.
        if (cancelled) return
        setStatus('load-error')
        setStatusDetail(errorDetail(error))
      })
    return () => {
      cancelled = true
    }
  }, [temaId, canAnnotate, loadSummary, debouncedSave])

  useEffect(() => {
    // Solo ediciones del usuario y con el resumen de esta visita ya cargado
    if (!canAnnotate || summaryRevision === 0 || loadedTemaRef.current !== temaId) return
    const state = useViewerStore.getState()
    if (!state.summaryLoaded || state.temaId !== temaId) return
    pendingRef.current = { temaId, content: state.summary }
    debouncedSave(temaId, state.summary)
  }, [summaryRevision, temaId, canAnnotate, debouncedSave])

  // Al ocultar o cerrar la página se envía lo pendiente (ver unload-saver);
  // al salir del tema dentro de la web, también.
  useEffect(() => {
    const unregister = registerUnloadSave({
      priority: UNLOAD_PRIORITY.summary,
      peek: () => {
        const pending = pendingRef.current
        if (!pending) return null
        try {
          return summarySave(pending.temaId, pending.content)
        } catch {
          return null // Sin sesión ya no se puede guardar.
        }
      },
      markSent: (result) => {
        pendingRef.current = null
        debouncedSave.cancel()
        const seq = ++saveSeq.current
        reportStatus(seq, 'saving')
        void result.then((ok) => reportStatus(seq, ok ? 'saved' : 'error'))
      },
    })
    return () => {
      unregister()
      debouncedSave.flush()
    }
  }, [temaId, debouncedSave, reportStatus])

  const panel = (
    <SummaryPanel
      canAnnotate={canAnnotate}
      isAuthenticated={authenticated}
      status={status}
      statusDetail={statusDetail}
      onEdit={() => {
        setStatus('pending')
        setStatusDetail(null)
      }}
    />
  )

  return (
    <>
      {/* Móvil: botón flotante que abre el resumen en un panel lateral */}
      <div className="md:hidden">
        <Sheet>
          <SheetTrigger
            className="fixed bottom-[4.75rem] right-3 z-30 inline-flex items-center gap-1.5 rounded-md border bg-background px-3 py-2 text-sm shadow-md hover:bg-muted"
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

      {amplio ? (
        <PanelSuperpuesto
          lado="derecha"
          titulo="Mi resumen"
          abierto={panelAbierto}
          onCerrar={() => setPanel(null)}
          ancho={380}
        >
          {panel}
        </PanelSuperpuesto>
      ) : (
        <>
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
      )}
    </>
  )
}

function SummaryPanel({
  canAnnotate,
  isAuthenticated,
  status,
  statusDetail,
  onEdit,
}: {
  canAnnotate: boolean
  isAuthenticated: boolean
  status: SaveStatus
  statusDetail: string | null
  onEdit: () => void
}) {
  const summary = useViewerStore((s) => s.summary)
  const summaryLoaded = useViewerStore((s) => s.summaryLoaded)
  const setSummary = useViewerStore((s) => s.setSummary)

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
          <p className="text-sm">
            {isAuthenticated
              ? 'El resumen propio está disponible en los temas que puedes leer.'
              : 'Inicia sesión para escribir tu propio resumen del tema.'}
          </p>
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
              {statusDetail && `: ${statusDetail}`}
            </span>
          </div>
        </>
      )}
    </div>
  )
}
