'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize2, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { InsigniaTema } from '@/components/identidad/insignia-tema'
import { LlamaTema } from '@/components/identidad/llama-tema'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { errorDetail } from '@/lib/supabase/errors'
import { temaHref } from '@/lib/oposiciones'
import type { ModoVisor } from '@/lib/personalizacion/modo-visor'
import { useViewerStore } from '@/store/viewer-store'
import { saveAprendido } from './viewer-data'

export interface TemaVecino {
  slug: string
  titulo: string
}

interface ViewerHeaderProps {
  oposicion: string
  temaId: number
  titulo: string
  /** Número del tema dentro de su bloque (insignia «TEMA N»). */
  numero?: number | null
  /** «CONSORCIO · ANEXO II · PARTE GENERAL». */
  kicker?: string | null
  /** Ejercicio en que cae, p. ej. «Primer ejercicio (test)». */
  ejercicio?: string | null
  canAnnotate: boolean
  anterior?: TemaVecino | null
  siguiente?: TemaVecino | null
  /** Modo de lectura (ver lib/personalizacion/modo-visor.ts). */
  modo?: ModoVisor
  onCambiarModo?: (modo: ModoVisor) => void
  /** Clases de ancho del contenido (las mismas que la columna de lectura). */
  ancho?: string
}

/**
 * Cabecera del visor: banda marina con kicker, insignia «TEMA N», título y
 * ejercicio, cinta de peligro y, debajo, las acciones del tema.
 */
export function ViewerHeader({
  oposicion,
  temaId,
  titulo,
  numero,
  kicker,
  ejercicio,
  canAnnotate,
  anterior,
  siguiente,
  modo = 'pagina',
  onCambiarModo,
  ancho = 'max-w-[47rem]',
}: ViewerHeaderProps) {
  return (
    <header>
      <div className="banda-marina">
        <div className={cn('mx-auto px-4 pt-4 pb-6 sm:px-6 sm:pt-5 sm:pb-7', ancho)}>
          <Link
            href={`/${oposicion}/`}
            className="inline-flex items-center gap-1.5 rounded text-sm text-white/85 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-ambar/70"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Volver al temario
          </Link>
          {kicker && (
            <p className="mt-4 text-xs font-medium tracking-[0.18em] text-melocoton uppercase">{kicker}</p>
          )}
          <div className="mt-3 flex flex-wrap items-start gap-x-3 gap-y-2">
            {numero != null && <InsigniaTema numero={numero} className="mt-1.5 sm:mt-2.5" />}
            <h1 className="min-w-0 basis-64 grow font-heading text-[1.75rem] leading-[1.15] font-extrabold tracking-[-0.01em] text-white sm:text-[2.25rem]">
              {titulo}
            </h1>
          </div>
          {ejercicio && <p className="mt-3 font-heading text-sm font-bold text-ambar">{ejercicio}</p>}
        </div>
      </div>
      <div className="franja-peligro" aria-hidden="true" />

      <div className={cn('mx-auto space-y-3 px-4 pt-5 pb-3 sm:px-6', ancho)}>
        {(canAnnotate || onCambiarModo) && (
          // @container: con la barra de secciones abierta y los dos paneles a
          // 1024 px la columna se queda en ~184 px; los botones se encogen.
          <div className="@container flex flex-wrap items-center gap-2">
            {canAnnotate && <AprendidoToggle temaId={temaId} />}
            {onCambiarModo && (
              // En móvil no hay modo amplio: la pantalla ya se aprovecha entera.
              <div
                role="group"
                aria-label="Modo de lectura"
                className="ml-auto hidden items-center rounded-lg border border-border bg-card p-0.5 md:inline-flex"
              >
                <BotonModo
                  activo={modo === 'pagina'}
                  onClick={() => onCambiarModo('pagina')}
                  icono={<FileText className="h-4 w-4" aria-hidden="true" />}
                  title="Columna de lectura con el índice y el resumen a los lados"
                >
                  Modo página
                </BotonModo>
                <BotonModo
                  activo={modo === 'amplio'}
                  onClick={() => onCambiarModo('amplio')}
                  icono={<Maximize2 className="h-4 w-4" aria-hidden="true" />}
                  title="Texto a todo el ancho; índice y resumen plegados"
                >
                  Modo amplio
                </BotonModo>
              </div>
            )}
          </div>
        )}
        <Vecinos oposicion={oposicion} anterior={anterior} siguiente={siguiente} />
      </div>
    </header>
  )
}

function BotonModo({
  activo,
  onClick,
  icono,
  title,
  children,
}: {
  activo: boolean
  onClick: () => void
  icono: React.ReactNode
  title: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      title={title}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[0.8rem] font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
        activo ? 'bg-marino text-white dark:bg-ambar dark:text-marino-profundo' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {icono}
      {/* En una columna muy estrecha, solo el icono (el nombre sigue para lectores de pantalla). */}
      <span className="@max-[18rem]:sr-only">{children}</span>
    </button>
  )
}

function Vecinos({
  oposicion,
  anterior,
  siguiente,
  grandes = false,
}: {
  oposicion: string
  anterior?: TemaVecino | null
  siguiente?: TemaVecino | null
  grandes?: boolean
}) {
  if (!anterior && !siguiente) return null
  const enlace = grandes
    ? 'flex min-w-0 flex-1 basis-56 items-center gap-2 rounded-lg border border-border bg-card px-4 py-3 outline-none hover:border-acento focus-visible:ring-3 focus-visible:ring-ring'
    : 'inline-flex max-w-[48%] items-center gap-1 rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring'
  return (
    <nav
      aria-label={grandes ? 'Seguir con otro tema' : 'Otros temas'}
      className={cn('flex flex-wrap justify-between gap-3 text-sm', grandes && 'mt-6')}
    >
      {anterior ? (
        <Link href={temaHref(oposicion, anterior.slug)} className={enlace}>
          <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            {grandes && <span className="block text-xs text-muted-foreground">Tema anterior</span>}
            <span className={cn('block truncate', grandes && 'font-heading font-bold text-titulo')}>
              {!grandes && <span className="sr-only">Tema anterior: </span>}
              {anterior.titulo}
            </span>
          </span>
        </Link>
      ) : (
        <span />
      )}
      {siguiente && (
        <Link href={temaHref(oposicion, siguiente.slug)} className={cn(enlace, 'justify-end text-right')}>
          <span className="min-w-0">
            {grandes && <span className="block text-xs text-muted-foreground">Tema siguiente</span>}
            <span className={cn('block truncate', grandes && 'font-heading font-bold text-titulo')}>
              {!grandes && <span className="sr-only">Tema siguiente: </span>}
              {siguiente.titulo}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      )}
    </nav>
  )
}

/**
 * Final del tema: el botón grande «Colorear la llama de este tema» y los
 * enlaces al anterior y al siguiente.
 */
export function FinDeTema({
  oposicion,
  temaId,
  anterior,
  siguiente,
}: {
  oposicion: string
  temaId: number
  anterior?: TemaVecino | null
  siguiente?: TemaVecino | null
}) {
  return (
    <section aria-label="Final del tema" className="mt-12">
      <div className="franja-peligro-fina rounded-t-lg" aria-hidden="true" />
      <div className="flex flex-col items-center gap-3 rounded-b-lg bg-marino px-5 py-6 text-center text-white">
        <p className="font-heading text-lg font-extrabold">¿Te lo sabes?</p>
        <AprendidoToggle temaId={temaId} grande />
        <p className="max-w-md text-sm text-white/85">
          Cada llama coloreada es un peldaño más en la Escalera al casco.
        </p>
      </div>
      <Vecinos oposicion={oposicion} anterior={anterior} siguiente={siguiente} grandes />
    </section>
  )
}

/** Interruptor "aprendido": la llama se colorea cuando el tema está aprendido. */
function AprendidoToggle({ temaId, grande = false }: { temaId: number; grande?: boolean }) {
  const aprendido = useViewerStore((s) => s.aprendido)
  const setAprendido = useViewerStore((s) => s.setAprendido)
  const [saving, setSaving] = useState(false)

  async function toggle() {
    if (aprendido === null) return
    const next = !aprendido
    setSaving(true)
    setAprendido(next)
    try {
      const saved = await saveAprendido(temaId, next)
      if (useViewerStore.getState().temaId === temaId) setAprendido(saved)
    } catch (error) {
      if (useViewerStore.getState().temaId === temaId) setAprendido(!next)
      toast.error('No se ha podido guardar «aprendido»', { description: errorDetail(error) })
    } finally {
      setSaving(false)
    }
  }

  const titulo = aprendido ? 'Marcado como aprendido. Pulsa para quitarlo.' : 'Marcar el tema como aprendido'

  if (grande) {
    return (
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={aprendido === null || saving}
        aria-pressed={aprendido === true}
        title={titulo}
        className={cn(
          'inline-flex min-h-12 items-center gap-2.5 rounded-xl px-5 py-2.5 font-heading text-base font-extrabold outline-none transition-colors',
          'focus-visible:ring-4 focus-visible:ring-ambar/60 disabled:opacity-60',
          aprendido
            ? 'bg-ambar text-marino-profundo hover:bg-ambar/90'
            : 'bg-acento text-acento-foreground hover:brightness-110',
        )}
      >
        <span className="flex size-9 items-center justify-center rounded-full bg-white/95" aria-hidden="true">
          <LlamaTema estado={aprendido ? 'aprendido' : 'pendiente'} className="size-7" />
        </span>
        {aprendido ? 'Llama coloreada: tema aprendido' : 'Colorear la llama de este tema'}
      </button>
    )
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void toggle()}
      disabled={aprendido === null || saving}
      aria-pressed={aprendido === true}
      className={cn('h-auto min-h-7 max-w-full gap-1.5 py-1 text-left whitespace-normal', aprendido && 'border-fuego')}
      title={titulo}
    >
      <LlamaTema estado={aprendido ? 'aprendido' : 'pendiente'} className="size-4" />
      {aprendido ? 'Aprendido' : 'Marcar como aprendido'}
    </Button>
  )
}
