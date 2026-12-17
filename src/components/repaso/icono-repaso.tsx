import { Bookmark } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Icono del Taller del repaso: un marcapáginas hueco (no está en el taller) o
 * relleno (está). Es el mismo en el botón, en la barra y en el estado vacío
 * del taller, para que se reconozca.
 */
export function IconoRepaso({ lleno, className }: { lleno: boolean; className?: string }) {
  return (
    <Bookmark
      aria-hidden="true"
      className={cn('shrink-0', className)}
      fill={lleno ? 'currentColor' : 'none'}
      strokeWidth={lleno ? 2 : 2.25}
    />
  )
}
