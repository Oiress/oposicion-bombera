'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Check, ChevronsUpDown } from 'lucide-react'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { OPOSICIONES, type OposicionSlug } from '@/lib/oposiciones'
import { hrefEnOtraOposicion } from '@/lib/secciones'
import { cn } from '@/lib/utils'
import { ConAyuda } from './con-ayuda'

/** Icono de la oposición dentro de su círculo de acento (como en las tarjetas). */
function InsigniaOposicion({ oposicion, className }: { oposicion: OposicionSlug; className?: string }) {
  const { Icono } = IDENTIDAD[oposicion]
  return (
    <span
      data-oposicion={oposicion}
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full bg-acento text-acento-foreground',
        className,
      )}
      aria-hidden="true"
    >
      <Icono className="size-[1.125rem]" />
    </span>
  )
}

/**
 * Cabecera de la barra: la oposición actual y, al pulsar, la lista para cambiar
 * a otra. Cambiar lleva a la misma sección de la otra oposición (o a su temario).
 */
export function SelectorOposicionBarra({
  oposicion,
  plegada,
  onNavegar,
}: {
  oposicion: OposicionSlug
  plegada: boolean
  onNavegar?: () => void
}) {
  const pathname = usePathname() ?? `/${oposicion}/`
  const [abierto, setAbierto] = useState(false)
  const { corto } = IDENTIDAD[oposicion]

  const disparador = (
    <PopoverTrigger
      nativeButton
      render={<button type="button" />}
      aria-label={`Oposición: ${corto}. Cambiar de oposición`}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg text-left outline-none transition-colors',
        'hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-sidebar-ring',
        plegada ? 'size-11 justify-center p-0' : 'p-2',
      )}
    >
      <InsigniaOposicion oposicion={oposicion} />
      {!plegada && (
        <>
          <span className="min-w-0 flex-1">
            <span className="block text-[0.6875rem] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              Oposición
            </span>
            <span className="block truncate font-heading text-[1.0625rem] leading-tight font-black tracking-[0.01em] text-titulo uppercase">
              {corto}
            </span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </>
      )}
    </PopoverTrigger>
  )

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <ConAyuda texto={`${corto} · cambiar de oposición`} activa={plegada}>
        {disparador}
      </ConAyuda>
      <PopoverContent
        side={plegada ? 'right' : 'bottom'}
        align="start"
        className="w-64 gap-1 p-1.5"
        aria-label="Cambiar de oposición"
      >
        <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">
          Cambiar de oposición
        </p>
        <ul className="flex flex-col gap-0.5">
          {OPOSICIONES.map((o) => {
            const actual = o.slug === oposicion
            return (
              <li key={o.slug}>
                <Link
                  href={actual ? pathname : hrefEnOtraOposicion(pathname, oposicion, o.slug)}
                  aria-current={actual ? 'true' : undefined}
                  onClick={() => {
                    setAbierto(false)
                    onNavegar?.()
                  }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-md p-1.5 text-sm outline-none transition-colors',
                    'hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
                    actual && 'font-semibold',
                  )}
                >
                  <InsigniaOposicion oposicion={o.slug} className="size-8" />
                  <span className="min-w-0 flex-1 truncate">{IDENTIDAD[o.slug].corto}</span>
                  {actual && <Check className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                </Link>
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
