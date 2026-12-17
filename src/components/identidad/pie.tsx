import { cn } from '@/lib/utils'
import { FranjaLlamas } from './franja-llamas'

/**
 * Pie de página como el del planificador: (llamas), cinta de peligro y barra
 * marino profundo. Las llamas solo van en la pantalla de elección. `nota` es
 * una línea pequeña y discreta debajo (p. ej. el aviso de los logotipos).
 */
export function Pie({
  izquierda,
  derecha,
  nota,
  llamas = false,
  className,
}: {
  izquierda: string
  derecha?: string
  nota?: string
  llamas?: boolean
  className?: string
}) {
  return (
    <footer className={cn('mt-auto', className)}>
      {llamas && <FranjaLlamas className="-mb-px" />}
      <div className="franja-peligro" aria-hidden="true" />
      <div className="bg-marino-profundo text-[0.8125rem] text-white">
        <div className="container mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
          <p>{izquierda}</p>
          {derecha && <p className="text-white/80">{derecha}</p>}
          {nota && <p className="w-full pt-1 text-xs text-white/70">{nota}</p>}
        </div>
      </div>
    </footer>
  )
}
