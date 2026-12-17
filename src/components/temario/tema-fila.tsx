import Link from 'next/link'
import { ListChecks } from 'lucide-react'
import { InsigniaTema } from '@/components/identidad/insignia-tema'
import { LLAMA_EXTERIOR } from '@/components/identidad/llama'
import { LlamaTema, type EstadoLlama } from '@/components/identidad/llama-tema'
import { cn } from '@/lib/utils'
import { temaHref } from '@/lib/oposiciones'
import type { TemaResumen } from '@/lib/temario'
import { esApto, formatoNota } from '@/lib/tests/nota'

export type EstadoTema = 'disponible' | 'en_preparacion' | 'aprendido'

export const ESTADO_TEMA_LABEL: Record<EstadoTema, string> = {
  disponible: 'Disponible',
  en_preparacion: 'Próximamente',
  aprendido: 'Aprendido',
}

interface TemaFilaProps {
  oposicion: string
  tema: TemaResumen
  estado: EstadoTema
  /** % leído (0–100), o null si no hay progreso o no hay sesión. */
  progreso: number | null
  /** Test del tema (si lo tiene): enlace, nº de preguntas y mejor nota. */
  test?: { href: string; preguntas: number; mejor: number | null } | null
}

function estadoLlama(estado: EstadoTema, progreso: number | null): EstadoLlama {
  if (estado === 'en_preparacion') return 'proximamente'
  if (estado === 'aprendido') return 'aprendido'
  return progreso !== null && progreso > 0 ? 'leyendo' : 'pendiente'
}

/**
 * Un tema en el temario, como en la hoja TEMARIO del planificador: insignia
 * «TEMA N», título, epígrafe con llamita y, a la derecha, la llama del tema
 * (hueca, medio llena o coloreada si está aprendido). Solo presentación.
 */
export function TemaFila({ oposicion, tema, estado, progreso, test }: TemaFilaProps) {
  const enlazable = estado !== 'en_preparacion'
  const llama = estadoLlama(estado, progreso)
  const etiqueta =
    llama === 'leyendo' ? `${progreso} %` : llama === 'pendiente' ? 'Pendiente' : ESTADO_TEMA_LABEL[estado]
  const etiquetaLectora = llama === 'leyendo' ? `Leído un ${progreso} %` : etiqueta

  const contenido = (
    <>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start gap-x-2.5 gap-y-1.5">
          <InsigniaTema numero={tema.numero} apagada={!enlazable} className="mt-px" />
          <h3
            className={cn(
              'min-w-0 basis-56 grow font-heading text-[1.0625rem] leading-snug font-extrabold',
              enlazable ? 'text-titulo decoration-2 underline-offset-[3px] group-hover:underline' : 'text-muted-foreground',
            )}
          >
            {tema.titulo}
          </h3>
        </div>
        {tema.titulo_oficial && tema.titulo_oficial !== tema.titulo && (
          <p className="mt-2 flex gap-1.5 text-sm leading-snug text-muted-foreground">
            <svg viewBox="0 0 24 24" className="mt-0.5 size-3.5 shrink-0" aria-hidden="true">
              <path d={LLAMA_EXTERIOR} fill={enlazable ? 'var(--fuego)' : 'currentColor'} />
            </svg>
            <span className="line-clamp-3">{tema.titulo_oficial}</span>
          </p>
        )}
      </div>
      <div className="flex w-[4.5rem] shrink-0 flex-col items-center gap-0.5 pt-0.5 text-center">
        <LlamaTema estado={llama} />
        <span className="text-[0.6875rem] leading-tight font-semibold text-muted-foreground" aria-hidden="true">
          {etiqueta}
        </span>
        <span className="sr-only">{etiquetaLectora}</span>
      </div>
    </>
  )

  return (
    <li className="separador-trazo" data-estado={estado}>
      {enlazable ? (
        <Link
          href={temaHref(oposicion, tema.slug)}
          className="group -mx-2 flex items-start gap-3 rounded-md px-2 py-3.5 outline-none hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring"
        >
          {contenido}
        </Link>
      ) : (
        <div className="flex items-start gap-3 py-3.5">{contenido}</div>
      )}
      {test && (
        <p className="-mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pb-3 text-[0.8125rem]">
          <Link
            href={test.href}
            className="inline-flex items-center gap-1.5 rounded font-semibold text-acento-texto underline-offset-[3px] outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          >
            <ListChecks className="size-4" aria-hidden="true" />
            Test<span className="sr-only"> del tema {tema.numero}</span> · {test.preguntas} preguntas
          </Link>
          {test.mejor !== null && (
            <span className={cn('font-semibold', esApto(test.mejor) ? 'text-exito' : 'text-muted-foreground')}>
              Mejor nota {formatoNota(test.mejor)}
            </span>
          )}
        </p>
      )}
    </li>
  )
}
