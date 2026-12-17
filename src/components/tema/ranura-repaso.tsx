'use client'

import { BotonRepaso } from '@/components/repaso/boton-repaso'
import { useViewerStore } from '@/store/viewer-store'
import { ANNOTATION_UI_ATTR } from './highlight-renderer'

/*
 * Sitio del botón «Añadir al Taller del repaso» (BotonRepaso, de
 * src/components/repaso/). Sin sesión no pinta nada. Va en dos sitios:
 *   - 'indice': al final de cada entrada del índice lateral (todos los niveles),
 *     en la columna derecha de la fila (ver sidebar-toc.tsx, clase toc-fila);
 *   - 'encabezado': al final de cada h2–h4 del texto, discreto (ver
 *     tema-mdx.tsx, clase t-repaso-ranura en globals.css).
 */

export interface RanuraRepasoProps {
  temaId: number
  /** id del encabezado (el mismo que el del índice). */
  ancla: string
  titulo: string
  nivel: number
  /** Posición en el índice del tema. */
  orden: number
  variante: 'indice' | 'encabezado'
}

export function RanuraRepaso(props: RanuraRepasoProps) {
  return <BotonRepaso {...props} />
}

/** Ranura junto a un encabezado del texto: busca su entrada en el índice. */
export function RanuraRepasoEncabezado({ temaId, ancla }: { temaId: number; ancla: string | undefined }) {
  const orden = useViewerStore((s) => (ancla ? s.toc.findIndex((i) => i.id === ancla) : -1))
  const item = useViewerStore((s) => (orden >= 0 ? s.toc[orden] : undefined))
  if (!ancla || !item) return null
  return (
    <span {...{ [ANNOTATION_UI_ATTR]: '' }} className="t-repaso-ranura">
      <RanuraRepaso
        temaId={temaId}
        ancla={ancla}
        titulo={item.text}
        nivel={item.level}
        orden={orden}
        variante="encabezado"
      />
    </span>
  )
}
