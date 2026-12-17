'use client'

import { useRef, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

export interface OpcionSegmentado<T extends string> {
  valor: T
  etiqueta: string
}

/**
 * Selector de una opción entre pocas (grupo de radio): «Al momento / Al
 * final», «10 / 20 / 30 / Todas»… Flechas para cambiar, como un radio.
 */
export function Segmentado<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  className,
}: {
  etiqueta: string
  opciones: OpcionSegmentado<T>[]
  valor: T
  onCambio: (valor: T) => void
  className?: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  function teclas(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    e.stopPropagation()
    const j = (i + delta + opciones.length) % opciones.length
    onCambio(opciones[j].valor)
    refs.current[j]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      className={cn('inline-flex max-w-full flex-wrap rounded-lg border border-input bg-background p-0.5', className)}
    >
      {opciones.map((o, i) => {
        const activo = o.valor === valor
        return (
          <button
            key={o.valor}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={activo}
            tabIndex={activo ? 0 : -1}
            onClick={() => onCambio(o.valor)}
            onKeyDown={(e) => teclas(e, i)}
            className={cn(
              'min-h-9 rounded-md px-3 font-heading text-sm font-bold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
              activo ? 'bg-marino text-white dark:bg-ambar dark:text-marino-profundo' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.etiqueta}
          </button>
        )
      })}
    </div>
  )
}
