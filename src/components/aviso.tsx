import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface AvisoProps {
  titulo: string
  children?: ReactNode
  /** Botones o enlaces bajo el texto. */
  acciones?: ReactNode
  /** 'alert' para errores; 'status' (por defecto) para estados normales. */
  role?: 'alert' | 'status'
  className?: string
}

/**
 * Mensaje de estado a página completa (sin sesión, sin permiso, en
 * preparación, error…). Solo presentación: el estilo de la web se cambia aquí.
 */
export function Aviso({ titulo, children, acciones, role = 'status', className }: AvisoProps) {
  return (
    <div className={cn('container mx-auto max-w-xl px-4 py-16 text-center', className)}>
      <h1 className="mb-3 font-heading text-2xl font-extrabold tracking-tight text-titulo">{titulo}</h1>
      {children && (
        <div className="space-y-2 text-muted-foreground" role={role}>
          {children}
        </div>
      )}
      {acciones && <div className="mt-8 flex flex-wrap justify-center gap-3">{acciones}</div>}
    </div>
  )
}
