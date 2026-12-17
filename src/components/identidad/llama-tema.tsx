import { useId } from 'react'
import { cn } from '@/lib/utils'
import { LLAMA_EXTERIOR, LLAMA_INTERIOR } from './llama'

/**
 * Estado de un tema como en el planificador: «colorea la llama de cada tema
 * cuando te lo hayas aprendido».
 * - pendiente: llama hueca;
 * - leyendo: medio llena (se ha leído algo);
 * - aprendido: llena con el degradado de fuego;
 * - proximamente: hueca y apagada (aún sin contenido).
 * Es decorativa: el estado se dice también en texto.
 */
export type EstadoLlama = 'pendiente' | 'leyendo' | 'aprendido' | 'proximamente'

export function LlamaTema({ estado, className }: { estado: EstadoLlama; className?: string }) {
  const id = useId()
  const fuego = `${id}-fuego`
  const mitad = `${id}-mitad`
  const apagada = estado === 'proximamente'
  const contorno = apagada ? 'var(--muted-foreground)' : 'var(--fuego)'
  const interior = apagada ? 'var(--muted-foreground)' : 'var(--naranja)'

  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('size-7 shrink-0', apagada && 'opacity-60', className)}
      aria-hidden="true"
      data-estado={estado}
    >
      <defs>
        <linearGradient id={fuego} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0381b" />
          <stop offset="55%" stopColor="#f77f00" />
          <stop offset="100%" stopColor="#fcbf49" />
        </linearGradient>
        <clipPath id={mitad}>
          <rect x="0" y="13" width="24" height="11" />
        </clipPath>
      </defs>
      {estado === 'aprendido' && <path d={LLAMA_EXTERIOR} fill={`url(#${fuego})`} />}
      {estado === 'leyendo' && (
        <path d={LLAMA_EXTERIOR} fill={`url(#${fuego})`} clipPath={`url(#${mitad})`} opacity="0.85" />
      )}
      <path
        d={LLAMA_EXTERIOR}
        fill="none"
        stroke={contorno}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {estado === 'aprendido' ? (
        <path d={LLAMA_INTERIOR} fill="#fff3c4" />
      ) : (
        <path d={LLAMA_INTERIOR} fill="none" stroke={interior} strokeWidth="1.3" strokeLinejoin="round" />
      )}
    </svg>
  )
}
