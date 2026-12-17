import { useId } from 'react'
import { cn } from '@/lib/utils'

/** Casco dorado de la meta de la Escalera (dibujo propio). Decorativo. */
export function Casco({ encendido, className }: { encendido: boolean; className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 160 110" className={cn('shrink-0', className)} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-halo`} cx="50%" cy="55%" r="50%">
          <stop offset="0%" stopColor="#f77f00" stopOpacity={encendido ? 0.55 : 0.22} />
          <stop offset="100%" stopColor="#f77f00" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-oro`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe9a8" />
          <stop offset="55%" stopColor="#fcbf49" />
          <stop offset="100%" stopColor="#b98f3e" />
        </linearGradient>
      </defs>
      <ellipse cx="80" cy="58" rx="78" ry="52" fill={`url(#${id}-halo)`} />
      {/* Cúpula */}
      <path
        d="M34 72c0-27 20-46 46-46s46 19 46 46z"
        fill={`url(#${id}-oro)`}
        stroke="#5c4310"
        strokeWidth="2"
      />
      {/* Cresta */}
      <path d="M80 26v46M66 29c-3 14-3 29-2 43M94 29c3 14 3 29 2 43" stroke="#b98f3e" strokeWidth="2.5" fill="none" />
      {/* Escudo frontal */}
      <path d="M68 40h24v18c0 7-6 11-12 13-6-2-12-6-12-13z" fill="#0b1d33" stroke="#5c4310" strokeWidth="2" />
      <path d="M80 44c1 4 4 6 5 9 1 3 0 7-5 8-5-1-6-5-5-8 1-3 4-5 5-9z" fill={encendido ? '#f77f00' : '#b98f3e'} />
      {/* Ala */}
      <path
        d="M18 74c18-5 106-5 124 0 6 2 6 9 0 11-20 6-104 6-124 0-6-2-6-9 0-11z"
        fill={`url(#${id}-oro)`}
        stroke="#5c4310"
        strokeWidth="2"
      />
    </svg>
  )
}
