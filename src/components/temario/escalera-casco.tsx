'use client'

import { useRef, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { HardHat } from 'lucide-react'
import { Casco } from '@/components/identidad/casco'
import { LLAMA_EXTERIOR } from '@/components/identidad/llama'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { Temario } from '@/lib/temario'
import type { Progresos } from '@/lib/use-progresos'

/**
 * Colores de los peldaños por bloque, de abajo arriba, como en la «Escalera
 * al casco» del planificador. Peldaño subido: relleno (texto con 5,5:1 o más);
 * pendiente: solo el borde.
 */
const PELDANO = [
  { relleno: 'bg-fuego-texto text-white dark:text-asfalto', borde: 'border-fuego', muestra: 'bg-fuego' },
  { relleno: 'bg-[#f77f00] text-asfalto', borde: 'border-[#f77f00]', muestra: 'bg-[#f77f00]' },
  { relleno: 'bg-[#fcbf49] text-asfalto', borde: 'border-[#fcbf49]', muestra: 'bg-[#fcbf49]' },
  { relleno: 'bg-[#ffe9a8] text-asfalto', borde: 'border-[#f1d58a]', muestra: 'bg-[#f1d58a]' },
] as const

/** Cuánto se estrecha la escalera arriba (en % del ancho, por cada lado). */
const ESTRECHAMIENTO = 13

interface EscaleraProps {
  temario: Temario
  progresos: Progresos | null
  conSesion: boolean
  oposicion: string
}

/** Botón de la cabecera del temario que abre la Escalera al casco. */
export function EscaleraCasco({ temario, progresos, conSesion, oposicion }: EscaleraProps) {
  const [open, setOpen] = useState(false)
  const listaRef = useRef<HTMLOListElement>(null)

  const peldanos = temario.bloques.flatMap((bloque, b) =>
    bloque.temas.map((tema) => ({ tema, bloque: b % PELDANO.length, bloqueTitulo: bloque.titulo })),
  )
  const total = peldanos.length
  const subidos = peldanos.filter((p) => progresos?.get(p.tema.id)?.aprendido).length
  const completa = total > 0 && subidos === total

  /** Al terminar de abrirse, lleva a la vista el último peldaño subido (o el primero). */
  function alAbrir(abierto: boolean) {
    const lista = listaRef.current
    if (!abierto || !lista) return
    const subidosEls = lista.querySelectorAll<HTMLElement>('[data-subido="true"]')
    const objetivo = subidosEls[subidosEls.length - 1] ?? lista.firstElementChild
    if (objetivo instanceof HTMLElement) objetivo.scrollIntoView({ block: 'center' })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen} onOpenChangeComplete={alAbrir}>
      <DialogTrigger
        className="inline-flex h-10 items-center gap-2 rounded-lg border-2 border-ambar px-3.5 font-heading text-sm font-black tracking-[0.02em] text-ambar uppercase outline-none hover:bg-ambar hover:text-marino-profundo focus-visible:ring-4 focus-visible:ring-ambar/50"
      >
        <HardHat className="size-4" aria-hidden="true" />
        Escalera
      </DialogTrigger>
      <DialogContent
        className="max-h-[min(92vh,64rem)] gap-0 overflow-y-auto bg-[#070b12] p-0 text-white ring-ambar/30 sm:max-w-2xl [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:hover:bg-white/10"
      >
        <div className="franja-peligro-fina" aria-hidden="true" />
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-6 sm:px-8">
          <div className="max-w-xs">
            <DialogTitle className="titulo-fuego text-[2rem] leading-none font-black sm:text-[2.5rem]">
              Escalera al casco
            </DialogTitle>
            <DialogDescription className="mt-3 text-sm text-melocoton">
              Sube un peldaño cada vez que te sepas un tema. ¡Llega hasta el casco!
            </DialogDescription>
          </div>
          <p className="mr-8 text-right font-heading">
            <span className="block text-lg font-black text-ambar">
              {subidos} / {total}
            </span>
            <span className="text-sm text-white/80">peldaños subidos</span>
          </p>
        </div>

        <div className="flex justify-center px-5 pt-2">
          <Casco encendido={completa} className="h-24 w-36 sm:h-28 sm:w-40" />
        </div>
        {completa && (
          <p className="text-center font-heading font-black text-ambar uppercase" role="status">
            ¡Casco conseguido!
          </p>
        )}

        <div className="relative mx-4 mt-2 mb-4 sm:mx-10">
          {/* Largueros dorados */}
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line x1="0.5" y1="100" x2={ESTRECHAMIENTO - 1} y2="0" stroke="#b98f3e" strokeWidth="5" vectorEffect="non-scaling-stroke" />
            <line x1="99.5" y1="100" x2={101 - ESTRECHAMIENTO} y2="0" stroke="#b98f3e" strokeWidth="5" vectorEffect="non-scaling-stroke" />
          </svg>
          <ol ref={listaRef} className="relative flex flex-col-reverse gap-1 py-1" aria-label="Peldaños, de abajo arriba">
            {peldanos.map(({ tema, bloque, bloqueTitulo }, i) => {
              const subido = progresos?.get(tema.id)?.aprendido === true
              const estilo = PELDANO[bloque]
              const margen = total > 1 ? 1.5 + (i / (total - 1)) * (ESTRECHAMIENTO - 1) : 1.5
              const style: CSSProperties = { marginInline: `${margen}%`, animationDelay: `${Math.min(i, 40) * 12}ms` }
              return (
                <li
                  key={tema.id}
                  data-subido={subido}
                  style={style}
                  className={cn(
                    'flex min-h-6 items-center gap-2 rounded-[3px] border-2 px-2 py-0.5 font-heading text-[0.75rem] leading-tight font-bold',
                    'motion-safe:animate-in motion-safe:fill-mode-both motion-safe:fade-in motion-safe:slide-in-from-bottom-1',
                    subido ? cn(estilo.relleno, 'border-transparent') : cn(estilo.borde, 'bg-white/5 text-white/85'),
                  )}
                >
                  {subido ? (
                    <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" aria-hidden="true">
                      <path d={LLAMA_EXTERIOR} fill="currentColor" />
                    </svg>
                  ) : (
                    <span className="size-3 shrink-0 rounded-full border-2 border-current" aria-hidden="true" />
                  )}
                  <span className="truncate">
                    {tema.numero}. {tema.titulo}
                  </span>
                  <span className="sr-only">
                    {' '}
                    ({bloqueTitulo}){subido ? ': subido' : ''}
                  </span>
                </li>
              )
            })}
          </ol>
        </div>

        <ul className="flex flex-wrap justify-center gap-x-5 gap-y-1.5 px-5 pb-4 text-xs text-white/85">
          {temario.bloques.map((bloque, b) => {
              if (bloque.temas.length === 0) return null
              const hechos = bloque.temas.filter((t) => progresos?.get(t.id)?.aprendido).length
              return (
                <li key={bloque.id} className="flex items-center gap-1.5">
                  <span className={cn('size-2.5 rounded-sm', PELDANO[b % PELDANO.length].muestra)} aria-hidden="true" />
                  {bloque.titulo}: {hechos}/{bloque.temas.length}
                </li>
              )
            })}
        </ul>
        {!conSesion && (
          <p className="px-5 pb-5 text-center text-sm text-white/85">
            <Link
              href={`/login/?next=${encodeURIComponent(`/${oposicion}/`)}`}
              className="font-semibold text-ambar underline underline-offset-2"
            >
              Inicia sesión
            </Link>{' '}
            para que tus temas aprendidos suban la escalera.
          </p>
        )}
        <div className="franja-peligro-fina" aria-hidden="true" />
      </DialogContent>
    </Dialog>
  )
}
