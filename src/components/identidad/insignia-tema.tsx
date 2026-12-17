import { cn } from '@/lib/utils'
import { LLAMA_EXTERIOR, LLAMA_INTERIOR } from './llama'

/**
 * Insignia «TEMA N»: píldora del color de acento de la oposición, con una
 * llamita y el texto en blanco (5,5:1 sobre el acento).
 */
export function InsigniaTema({
  numero,
  apagada = false,
  className,
}: {
  numero: number | string
  /** Gris, para temas sin contenido todavía. */
  apagada?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-[4px] px-2 py-1 font-heading text-[0.8125rem] leading-none font-black tracking-[0.02em] whitespace-nowrap uppercase',
        apagada ? 'bg-muted text-muted-foreground' : 'bg-acento text-acento-foreground',
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
        <path d={LLAMA_EXTERIOR} fill={apagada ? 'currentColor' : '#fcbf49'} />
        <path d={LLAMA_INTERIOR} fill={apagada ? 'transparent' : '#fff3c4'} />
      </svg>
      Tema {numero}
    </span>
  )
}
