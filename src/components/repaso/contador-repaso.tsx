'use client'

import { useSession } from '@/lib/auth/session'
import { usePendientes, useRepasoSesion } from '@/lib/repaso/store'
import { cn } from '@/lib/utils'

export interface ContadorRepasoProps {
  /**
   * Slug de la oposición cuyos pendientes se cuentan (p. ej. 'consorcio').
   * Sin él, cuenta los de todas.
   */
  oposicion?: string | null
  /** Clases extra (posición, tamaño); el color ya funciona sobre fondo claro y marino. */
  className?: string
}

/** Pendientes del taller, o null sin sesión, mientras se carga o con cero. */
function usePendientesVisibles(oposicion: string | null | undefined): number | null {
  useRepasoSesion()
  const { status } = useSession()
  const pendientes = usePendientes(oposicion)
  if (status !== 'signed-in' || !pendientes) return null
  return pendientes
}

/** El número (99+ como mucho) y, para lectores de pantalla, «, N pendientes». */
function TextoPendientes({ pendientes }: { pendientes: number }) {
  return (
    <>
      <span aria-hidden="true">{pendientes > 99 ? '99+' : String(pendientes)}</span>
      <span className="sr-only">
        , {pendientes} {pendientes === 1 ? 'pendiente' : 'pendientes'}
      </span>
    </>
  )
}

/**
 * Número de apartados pendientes del Taller del repaso, en una pastilla. No
 * ocupa sitio sin sesión, mientras se carga ni con cero pendientes. Va dentro
 * de un enlace o una entrada de menú: el número se lee como «, N pendientes».
 */
export function ContadorRepaso({ oposicion, className }: ContadorRepasoProps) {
  const pendientes = usePendientesVisibles(oposicion)
  if (pendientes === null) return null
  return (
    <span
      data-slot="contador-repaso"
      className={cn(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-acento px-1.5 font-heading text-[0.6875rem] leading-none font-black text-acento-foreground tabular-nums',
        className,
      )}
    >
      <TextoPendientes pendientes={pendientes} />
    </span>
  )
}

/**
 * El mismo contador, solo el texto: para la barra lateral de secciones
 * (`Contador` de SECCIONES), que ya lo pinta como píldora o insignia.
 */
export function ContadorRepasoSeccion({ oposicion }: { oposicion: string }) {
  const pendientes = usePendientesVisibles(oposicion)
  if (pendientes === null) return null
  return <TextoPendientes pendientes={pendientes} />
}
