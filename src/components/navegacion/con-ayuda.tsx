'use client'

import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * Texto de ayuda a la derecha de un elemento de la barra plegada (al pasar el
 * ratón o al llegar con el teclado). El nombre accesible lo lleva el propio
 * elemento; esto es solo la ayuda visual.
 *
 * Siempre envuelve (y se desactiva si la barra está desplegada) para que al
 * plegar o desplegar no se vuelva a crear el elemento y no se pierda el foco.
 */
export function ConAyuda({
  texto,
  activa,
  children,
}: {
  texto: string
  activa: boolean
  children: ReactElement
}) {
  return (
    <Tooltip disabled={!activa}>
      <TooltipTrigger render={children} />
      <TooltipContent side="right" sideOffset={10}>
        {texto}
      </TooltipContent>
    </Tooltip>
  )
}
