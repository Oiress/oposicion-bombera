'use client'

import { useEffect, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ImagePlus, List, LocateFixed, NotebookPen, PenLine, Type, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useViewerStore } from '@/store/viewer-store'
import { DrawingToolbar } from './drawing-toolbar'
import { anclaEnPantalla, elegirAncla, sinSaltos } from './insertos'
import { usePersonalizacion } from './personalizacion-store'

/**
 * Barra «Añadir» del visor, siempre a mano: Texto, Imagen y Dibujo.
 *
 * - En escritorio va pegada arriba del texto (sticky dentro del contenedor del
 *   visor). En modo amplio lleva también los botones de los paneles plegados
 *   (Índice y Resumen).
 * - En móvil va abajo, en el borde inferior del visor.
 *
 * Al pulsar Texto o Imagen aparecen los puntos «Añadir aquí» entre los bloques
 * y la barra ofrece «Aquí» (detrás del bloque que se está leyendo) y Cancelar.
 * Con Dibujo, la barra pasa a ser la de las herramientas de dibujo.
 */
export function BarraAnadir({
  variante,
  amplio = false,
  ancho,
}: {
  variante: 'escritorio' | 'movil'
  amplio?: boolean
  /** Clases de ancho del contenido (las de la columna de lectura). */
  ancho?: string
}) {
  const colocando = usePersonalizacion((s) => s.colocando)
  const carga = usePersonalizacion((s) => s.cargaInsertos)
  const panel = usePersonalizacion((s) => s.panel)
  const drawingMode = useViewerStore((s) => s.drawingMode)
  const movil = variante === 'movil'

  // Escape cancela la colocación (lo atiende solo la barra de escritorio, que siempre está montada).
  useEffect(() => {
    if (movil || !colocando) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sinSaltos(() => usePersonalizacion.getState().setColocando(null))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [movil, colocando])

  function colocar(accion: 'texto' | 'imagen') {
    const s = usePersonalizacion.getState()
    useViewerStore.getState().setDrawingMode(false)
    sinSaltos(() => {
      if (s.colocando?.accion === accion) s.setColocando(null)
      else s.setColocando({ accion })
    })
  }

  function dibujo() {
    if (usePersonalizacion.getState().colocando) sinSaltos(() => usePersonalizacion.getState().setColocando(null))
    usePersonalizacion.getState().setNuevo(null)
    useViewerStore.getState().setDrawingMode(!drawingMode)
  }

  function aqui() {
    const pid = anclaEnPantalla()
    if (!pid) {
      toast('Desplázate hasta el sitio donde lo quieres y vuelve a pulsar «Aquí»', {
        description: 'O pulsa uno de los puntos «Añadir aquí» que salen entre los párrafos.',
      })
      return
    }
    sinSaltos(() => void elegirAncla(pid))
  }

  const noDisponible = carga !== 'listo'
  const motivo =
    carga === 'error' ? 'No se han podido cargar tus añadidos de este tema' : 'Cargando tus añadidos…'

  let contenido: ReactNode
  if (drawingMode) {
    contenido = <DrawingToolbar compacta={movil} />
  } else if (colocando) {
    const mover = colocando.accion === 'mover'
    contenido = (
      <div className="flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-1" role="status">
        <p className={cn('text-sm text-foreground/85', movil && 'w-full text-center text-xs')}>
          {mover ? 'Elige adónde moverlo: pulsa «Mover aquí».' : 'Elige el sitio: pulsa «Añadir aquí» entre los párrafos.'}
        </p>
        <BotonBarra onClick={aqui} icono={<LocateFixed />} compacto={false}>
          Aquí, donde leo
        </BotonBarra>
        <BotonBarra onClick={() => sinSaltos(() => usePersonalizacion.getState().setColocando(null))} icono={<X />} compacto={false} sutil>
          Cancelar
        </BotonBarra>
      </div>
    )
  } else {
    const anadir = (
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Añadir al tema">
        {!movil && <span className="mr-1 font-heading text-xs font-extrabold tracking-[0.14em] text-muted-foreground uppercase">Añadir</span>}
        <BotonBarra
          onClick={() => colocar('texto')}
          icono={<Type />}
          compacto={movil}
          disabled={noDisponible}
          title={noDisponible ? motivo : 'Añadir un texto tuyo en cualquier sitio del tema'}
        >
          Texto
        </BotonBarra>
        <BotonBarra
          onClick={() => colocar('imagen')}
          icono={<ImagePlus />}
          compacto={movil}
          disabled={noDisponible}
          title={noDisponible ? motivo : 'Añadir una imagen: archivo, foto, pegar o arrastrar'}
        >
          Imagen
        </BotonBarra>
        <BotonBarra
          onClick={dibujo}
          icono={<PenLine />}
          compacto={movil}
          pulsado={drawingMode}
          title="Dibujar encima del tema con lápiz, marcador y goma"
        >
          Dibujo
        </BotonBarra>
      </div>
    )
    contenido =
      amplio && !movil ? (
        <div className="flex w-full items-center justify-between gap-2">
          <BotonBarra
            onClick={() => usePersonalizacion.getState().setPanel(panel === 'indice' ? null : 'indice')}
            icono={<List />}
            pulsado={panel === 'indice'}
            sutil
          >
            Índice y notas
          </BotonBarra>
          {anadir}
          <BotonBarra
            onClick={() => usePersonalizacion.getState().setPanel(panel === 'resumen' ? null : 'resumen')}
            icono={<NotebookPen />}
            pulsado={panel === 'resumen'}
            sutil
          >
            Mi resumen
          </BotonBarra>
        </div>
      ) : (
        anadir
      )
  }

  if (movil) {
    return (
      <div
        role="region"
        aria-label="Barra para añadir al tema"
        className="absolute inset-x-0 bottom-0 z-30 border-t bg-background/95 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgb(0_0_0/0.06)] backdrop-blur md:hidden"
      >
        <div className="flex min-h-11 items-center justify-center">{contenido}</div>
      </div>
    )
  }
  return (
    <div
      role="region"
      aria-label="Barra para añadir al tema"
      className="sticky top-0 z-20 hidden border-b bg-background/95 backdrop-blur md:block"
    >
      <div className={cn('mx-auto flex min-h-12 items-center justify-center px-4 py-1.5 sm:px-6', ancho)}>{contenido}</div>
    </div>
  )
}

function BotonBarra({
  onClick,
  icono,
  children,
  compacto = false,
  pulsado,
  disabled,
  title,
  sutil = false,
}: {
  onClick: () => void
  icono: ReactNode
  children: ReactNode
  compacto?: boolean
  pulsado?: boolean
  disabled?: boolean
  title?: string
  sutil?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pulsado}
      disabled={disabled}
      title={title}
      className={cn(
        'barra-boton inline-flex items-center justify-center gap-1.5 rounded-lg border font-heading font-bold outline-none transition-colors',
        'focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        compacto ? 'min-h-11 min-w-[4.5rem] flex-col gap-0.5 px-2 py-1 text-[0.6875rem]' : 'min-h-9 px-3 text-sm',
        pulsado
          ? 'border-marino bg-marino text-white dark:border-ambar dark:bg-ambar dark:text-marino-profundo'
          : sutil
            ? 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
            : 'border-border bg-card text-foreground hover:border-input hover:bg-muted',
      )}
    >
      <span aria-hidden="true" className="contents">
        {icono}
      </span>
      {children}
    </button>
  )
}
