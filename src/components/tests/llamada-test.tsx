import Link from 'next/link'
import { ArrowRight, ListChecks } from 'lucide-react'
import { hacerTestHref } from '@/lib/tests/rutas'
import { cn } from '@/lib/utils'
import { ACCION_PRINCIPAL } from './estilos'

/**
 * Llamada al final de un tema (donde antes iba «Ponte a prueba»): «Pon a
 * prueba este tema: N preguntas → Hacer el test».
 */
export function LlamadaTest({ oposicion, temaSlug, preguntas }: { oposicion: string; temaSlug: string; preguntas: number }) {
  return (
    <section
      aria-labelledby="llamada-test"
      className="mt-12 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border-2 border-acento bg-card px-5 py-4"
    >
      <span
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-acento text-acento-foreground"
        aria-hidden="true"
      >
        <ListChecks className="size-6" />
      </span>
      <div className="min-w-0 flex-1 basis-52">
        <h2 id="llamada-test" className="font-heading text-lg leading-snug font-extrabold text-titulo">
          Pon a prueba este tema: {preguntas} {preguntas === 1 ? 'pregunta' : 'preguntas'}
        </h2>
        <p className="text-sm text-muted-foreground">Tipo test, como en el examen: cada error resta un tercio.</p>
      </div>
      <Link href={hacerTestHref(oposicion, { modo: 'tema', tema: temaSlug })} className={cn(ACCION_PRINCIPAL, 'gap-1.5')}>
        Hacer el test
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </section>
  )
}
