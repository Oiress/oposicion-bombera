'use client'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSession } from '@/lib/auth/session'
import { alternarApartado, useApartadoEnRepaso, useRepasoSesion } from '@/lib/repaso/store'
import { cn } from '@/lib/utils'
import { IconoRepaso } from './icono-repaso'

export interface BotonRepasoProps {
  /** temas.id del tema. */
  temaId: number
  /** id del encabezado (entrada `id` del índice del tema). */
  ancla: string
  /** Texto del encabezado. */
  titulo: string
  /** 2 a 4 (h2…h4). */
  nivel: number
  /** Posición del encabezado en el índice del tema (0, 1, 2…). */
  orden: number
  /** 'indice': compacto, a la derecha de cada entrada; 'encabezado': discreto, junto al título. */
  variante: 'indice' | 'encabezado'
  className?: string
}

/**
 * Añade o quita un apartado del Taller del repaso. Es un botón de alternar
 * (aria-pressed) con el título del apartado en su nombre accesible. Sin
 * sesión no se muestra. El cambio se ve al momento; si no se puede guardar,
 * se deshace y sale un aviso.
 */
export function BotonRepaso({ temaId, ancla, titulo, nivel, orden, variante, className }: BotonRepasoProps) {
  useRepasoSesion()
  const { status } = useSession()
  const { fila, ocupado, carga } = useApartadoEnRepaso(temaId, ancla)

  if (status !== 'signed-in') return null

  const dentro = !!fila
  const preparado = carga === 'listo'
  const nombre = dentro
    ? `Quitar “${titulo}” del Taller del repaso`
    : `Añadir “${titulo}” al Taller del repaso`
  const ayuda = !preparado
    ? carga === 'error'
      ? 'No se ha podido cargar el Taller del repaso'
      : 'Cargando el Taller del repaso…'
    : dentro
      ? 'En el Taller del repaso · pulsa para quitarlo'
      : 'Añadir al Taller del repaso'

  function pulsar() {
    if (!preparado || ocupado) return
    void alternarApartado({ temaId, ancla, titulo, nivel, orden })
  }

  return (
    <Tooltip>
      <TooltipTrigger
        delay={350}
        closeOnClick={false}
        render={
          <button
            type="button"
            aria-pressed={dentro}
            aria-label={nombre}
            aria-disabled={!preparado || undefined}
            aria-busy={ocupado || undefined}
            data-repaso={dentro ? 'dentro' : 'fuera'}
            data-variante={variante}
            onClick={(e) => {
              // Dentro de un enlace del índice: que no navegue.
              e.preventDefault()
              e.stopPropagation()
              pulsar()
            }}
            className={cn(
              // Zona táctil: el ::after amplía la superficie sin mover nada.
              'relative inline-flex shrink-0 items-center justify-center rounded-md outline-none transition-colors',
              'after:absolute after:content-[""] focus-visible:ring-3 focus-visible:ring-ring',
              'aria-disabled:cursor-progress aria-disabled:opacity-50',
              variante === 'indice'
                ? 'size-8 after:-inset-1 [&_svg]:size-4'
                : 'size-9 align-middle after:-inset-1 [&_svg]:size-[1.125rem]',
              dentro
                ? 'text-acento-texto hover:bg-accent'
                : variante === 'indice'
                  ? 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  : 'text-muted-foreground/80 hover:bg-accent hover:text-foreground',
              ocupado && 'opacity-70',
              className,
            )}
          />
        }
      >
        <IconoRepaso lleno={dentro} />
      </TooltipTrigger>
      <TooltipContent side={variante === 'indice' ? 'left' : 'top'}>{ayuda}</TooltipContent>
    </Tooltip>
  )
}
