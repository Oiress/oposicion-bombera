import { cn } from '@/lib/utils'
import { FranjaLlamas } from './franja-llamas'

/**
 * Pie de página como el del planificador: (llamas), cinta de peligro y barra
 * marino profundo. Las llamas solo van en la pantalla de elección.
 */
export function Pie({
  izquierda,
  derecha,
  llamas = false,
  className,
}: {
  izquierda: string
  derecha?: string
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
        </div>
      </div>
    </footer>
  )
}
