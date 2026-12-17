'use client'

import { cn } from '@/lib/utils'

export type EstadoCasilla = 'blanco' | 'respondida' | 'acierto' | 'error'

export interface Casilla {
  estado: EstadoCasilla
  marcada: boolean
}

const TEXTO: Record<EstadoCasilla, string> = {
  blanco: 'en blanco',
  respondida: 'respondida',
  acierto: 'acertada',
  error: 'fallada',
}

/**
 * Cuadrícula para saltar entre preguntas: cada casilla dice si está
 * respondida, en blanco o marcada para revisar (y, con corrección al
 * momento, si se acertó).
 */
export function Cuadricula({
  casillas,
  actual,
  onIr,
}: {
  casillas: Casilla[]
  actual: number
  onIr: (indice: number) => void
}) {
  return (
    <ol className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1.5" aria-label="Preguntas del test">
      {casillas.map((c, i) => {
        const esActual = i === actual
        return (
          <li key={i}>
            <button
              type="button"
              onClick={() => onIr(i)}
              aria-current={esActual ? 'step' : undefined}
              aria-label={`Pregunta ${i + 1}: ${TEXTO[c.estado]}${c.marcada ? ', marcada para revisar' : ''}`}
              className={cn(
                'relative flex h-10 w-full items-center justify-center rounded-md border-[1.5px] font-heading text-sm font-extrabold tabular-nums outline-none transition-colors',
                'focus-visible:ring-3 focus-visible:ring-ring',
                c.estado === 'blanco' && 'border-input bg-background text-foreground hover:border-acento',
                c.estado === 'respondida' && 'border-marino bg-marino text-white dark:border-ambar dark:bg-ambar dark:text-marino-profundo',
                c.estado === 'acierto' && 'border-exito bg-exito-suave text-exito',
                c.estado === 'error' && 'border-[var(--ojo-borde)] bg-[var(--ojo)] text-[var(--ojo-fg)]',
                esActual && 'ring-3 ring-acento ring-offset-2 ring-offset-background',
              )}
            >
              {i + 1}
              {c.marcada && (
                <span
                  className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-background bg-ambar"
                  aria-hidden="true"
                />
              )}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

/** Leyenda de la cuadrícula. */
export function LeyendaCuadricula({ conCorreccion }: { conCorreccion: boolean }) {
  const muestra = 'inline-block size-3.5 shrink-0 rounded-[3px] border-[1.5px] align-[-2px]'
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {conCorreccion ? (
        <>
          <li className="flex items-center gap-1.5">
            <span className={cn(muestra, 'border-exito bg-exito-suave')} aria-hidden="true" /> Acertada
          </li>
          <li className="flex items-center gap-1.5">
            <span className={cn(muestra, 'border-[var(--ojo-borde)] bg-[var(--ojo)]')} aria-hidden="true" /> Fallada
          </li>
        </>
      ) : (
        <li className="flex items-center gap-1.5">
          <span className={cn(muestra, 'border-marino bg-marino dark:border-ambar dark:bg-ambar')} aria-hidden="true" />{' '}
          Respondida
        </li>
      )}
      <li className="flex items-center gap-1.5">
        <span className={cn(muestra, 'border-input bg-background')} aria-hidden="true" /> En blanco
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-full bg-ambar" aria-hidden="true" /> Para revisar
      </li>
    </ul>
  )
}
