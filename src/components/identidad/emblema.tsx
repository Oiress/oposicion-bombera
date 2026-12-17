import { useId } from 'react'
import { cn } from '@/lib/utils'
import { LLAMA_EXTERIOR, LLAMA_INTERIOR } from './llama'

/**
 * Emblema propio de la web: escudo marino con ribete ámbar, casco y llama.
 * Dibujo original: no reproduce ningún escudo ni logotipo oficial.
 */
export function Emblema({ className, titulo }: { className?: string; titulo?: string }) {
  const id = useId()
  const fuego = `${id}-fuego`
  const casco = `${id}-casco`
  return (
    <svg
      viewBox="0 0 64 72"
      className={cn('shrink-0', className)}
      role={titulo ? 'img' : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      <defs>
        <linearGradient id={fuego} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0381b" />
          <stop offset="60%" stopColor="#f77f00" />
          <stop offset="100%" stopColor="#fcbf49" />
        </linearGradient>
        <linearGradient id={casco} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffd27a" />
          <stop offset="100%" stopColor="#d99a2b" />
        </linearGradient>
      </defs>
      {/* Escudo */}
      <path
        d="M32 2.5 58.5 11v24.5c0 16.4-11.6 27.6-26.5 34C17.1 63.1 5.5 51.9 5.5 35.5V11z"
        fill="#0b1d33"
        stroke="#fcbf49"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M32 8.5 53 15.3v20.2c0 13-8.9 22.3-21 27.8-12.1-5.5-21-14.8-21-27.8V15.3z"
        fill="none"
        stroke="#0a416a"
        strokeWidth="1.5"
      />
      {/* Llama */}
      <g transform="translate(19.5 7) scale(1.05)">
        <path d={LLAMA_EXTERIOR} fill={`url(#${fuego})`} />
        <path d={LLAMA_INTERIOR} fill="#fff3c4" />
      </g>
      {/* Casco */}
      <path d="M19 47c0-8.2 5.8-13.5 13-13.5S45 38.8 45 47z" fill={`url(#${casco})`} stroke="#0b1d33" strokeWidth="1.2" />
      <path d="M32 33.5v13.5" stroke="#0b1d33" strokeWidth="1.2" />
      <path d="M14 47h36c0 2.8-2 4.5-4.6 4.5H18.6C16 51.5 14 49.8 14 47z" fill="#e0381b" stroke="#0b1d33" strokeWidth="1.2" />
    </svg>
  )
}
