'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { LlamaTema } from '@/components/identidad/llama-tema'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { useSession } from '@/lib/auth/session'
import { cn } from '@/lib/utils'
import { OPOSICIONES, ULTIMA_OPOSICION_KEY, type OposicionInfo } from '@/lib/oposiciones'
import { contarAprendidos, useProgresos } from '@/lib/use-progresos'
import { useTemario } from '@/lib/use-temario'
import { IDENTIDAD } from './identidad'
import type { LogoOposicion, LogosOposicion } from './logos'

/** Llamas de la mini fila de progreso de cada tarjeta. */
const LLAMAS_FILA = 10

/**
 * Las tres oposiciones para elegir. La última elegida se destaca, pero no se
 * salta esta pantalla. Cada tarjeta lee su temario (público) para contar los
 * temas y, con sesión, cuántos están aprendidos. `logos` trae, de las que
 * tienen logotipo en public/logos/, su URL (se buscan al compilar).
 */
export function SelectorOposicion({ logos = {} }: { logos?: LogosOposicion }) {
  const [ultima] = useLocalStorage<string | null>(ULTIMA_OPOSICION_KEY, null)

  return (
    <ul className="grid gap-5 md:grid-cols-3">
      {OPOSICIONES.map((o) => (
        <TarjetaOposicion key={o.slug} oposicion={o} esUltima={ultima === o.slug} logo={logos[o.slug] ?? null} />
      ))}
    </ul>
  )
}

function TarjetaOposicion({
  oposicion: o,
  esUltima,
  logo,
}: {
  oposicion: OposicionInfo
  esUltima: boolean
  logo: LogoOposicion | null
}) {
  const { corto, organismo, Icono, logoAlt } = IDENTIDAD[o.slug]
  const temarioState = useTemario(o.slug)
  const session = useSession()
  const temario = temarioState.status === 'ready' ? temarioState.temario : null
  const userId = session.status === 'signed-in' ? (session.user?.id ?? null) : null
  const progresos = useProgresos(userId, temario)

  const total = temario?.temas.length ?? 0
  const activa = (temario?.oposicion.estado ?? o.estado) === 'activa' && (temario === null || total > 0)
  const aprendidos = temario ? contarAprendidos(temario, progresos) : 0
  const llenas = total > 0 ? Math.round((aprendidos / total) * LLAMAS_FILA) : 0

  return (
    <li data-oposicion={o.slug}>
      <Link
        href={`/${o.slug}/`}
        className={cn(
          'group flex h-full flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-lg shadow-black/25 outline-none',
          'transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
          'focus-visible:ring-4 focus-visible:ring-ambar focus-visible:ring-offset-2 focus-visible:ring-offset-marino',
          esUltima && 'ring-2 ring-ambar',
        )}
      >
        <div className="franja-peligro-fina" aria-hidden="true" />
        <div className={cn('h-1', activa ? 'bg-acento' : 'bg-muted-foreground/40')} aria-hidden="true" />
        <div className="flex flex-1 flex-col gap-2 p-5">
          <div className="mb-1 flex items-start justify-between gap-3">
            {logo ? (
              // Caja fija: todos los logos ocupan lo mismo y object-contain
              // evita deformarlos. La placa es la misma en claro y en oscuro:
              // blanca, o marino (#0a416a fijo, no el token, que en oscuro se
              // funde con la tarjeta) para los logos de letras blancas.
              <span
                className={cn(
                  'flex h-20 w-32 shrink-0 items-center justify-center rounded-lg border p-1.5 shadow-sm',
                  logo.placa === 'oscura'
                    ? 'border-transparent bg-[#0a416a] dark:border-white/30'
                    : 'border-marino/15 bg-white dark:border-white/30',
                )}
              >
                <Image
                  src={logo.src}
                  alt={logoAlt}
                  width={192}
                  height={96}
                  className="h-full w-full object-contain"
                />
              </span>
            ) : (
              <span
                className={cn(
                  'flex size-12 items-center justify-center rounded-full',
                  activa ? 'bg-acento text-acento-foreground' : 'bg-muted text-muted-foreground',
                )}
                aria-hidden="true"
              >
                <Icono className="size-6" />
              </span>
            )}
            <div className="flex flex-col items-end gap-1 text-right">
              {esUltima && (
                <span
                  className="rounded bg-marino px-2 py-0.5 font-heading text-[0.6875rem] font-black tracking-[0.08em] text-ambar uppercase"
                >
                  Tu última elección
                </span>
              )}
              {!activa && (
                <span className="rounded bg-muted px-2 py-0.5 font-heading text-[0.6875rem] font-black tracking-[0.08em] text-muted-foreground uppercase">
                  Próximamente
                </span>
              )}
            </div>
          </div>
          <h2
            className={cn(
              'font-heading text-[1.75rem] leading-tight font-black tracking-[-0.01em] uppercase',
              activa ? 'text-titulo' : 'text-muted-foreground',
            )}
          >
            {corto}
          </h2>
          <p className="text-sm text-muted-foreground">{organismo}</p>
          <p className="flex-1 text-sm">{o.descripcion}</p>

          <div className="mt-2 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
            {total > 0 && (
              <span className="rounded bg-marino px-2 py-1 font-heading text-xs font-black tracking-[0.04em] text-ambar">
                {total} temas
              </span>
            )}
            {total > 0 && progresos && (
              <span className="flex items-center gap-2">
                <span className="flex" aria-hidden="true">
                  {Array.from({ length: LLAMAS_FILA }, (_, i) => (
                    <LlamaTema key={i} estado={i < llenas ? 'aprendido' : 'pendiente'} className="-mx-px size-4" />
                  ))}
                </span>
                <span className="text-xs text-muted-foreground">
                  {aprendidos} de {total}
                  <span className="sr-only"> temas aprendidos</span>
                </span>
              </span>
            )}
            {!activa && total === 0 && <span className="sr-only">Sin temas todavía.</span>}
          </div>

          <span
            className={cn(
              'mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold',
              activa
                ? 'bg-acento text-acento-foreground group-hover:brightness-110'
                : 'border border-input text-foreground group-hover:bg-muted',
            )}
            aria-hidden="true"
          >
            {activa ? 'Entrar' : 'Ver qué hay'} <ArrowRight className="size-4" />
          </span>
        </div>
      </Link>
    </li>
  )
}
