'use client'

import { forwardRef, type ReactNode } from 'react'
import { Check, CircleDot, Flag, X } from 'lucide-react'
import { veredicto } from '@/lib/tests/nota'
import type { Letra, PreguntaTest } from '@/lib/tests/tipos'

/*
 * Pregunta de test con el aspecto de la <Pregunta> de los temas (clases t-*
 * de globals.css): opciones como botones, «TU RESPUESTA», «LA CORRECTA» y el
 * recuadro de la explicación. El HTML de enunciado, opciones y explicación
 * viene ya generado al compilar (con KaTeX) desde el almacén privado, que
 * solo escribe el script de subida: se pinta tal cual, con los estilos de
 * lectura (.tema-content).
 *
 * El orden de las opciones es siempre a, b, c, d: nunca se baraja.
 */

const ICONO = { 'aria-hidden': true, focusable: false } as const

type EstadoOpcion = 'acierto' | 'fallo' | 'correcta' | 'atenuada' | 'elegida'

function MarcaOpcion({ estado }: { estado: EstadoOpcion | undefined }) {
  if (!estado || estado === 'atenuada') return null
  if (estado === 'elegida') {
    return (
      <span className="t-opcion-estado">
        <CircleDot {...ICONO} />
        Tu respuesta
      </span>
    )
  }
  if (estado === 'fallo') {
    return (
      <span className="t-opcion-estado">
        <X {...ICONO} />
        Tu respuesta
      </span>
    )
  }
  return (
    <span className="t-opcion-estado">
      <Check {...ICONO} />
      {estado === 'acierto' ? 'Correcta' : 'La correcta'}
    </span>
  )
}

export interface PreguntaTestProps {
  pregunta: PreguntaTest
  /** «Pregunta 3 de 20». */
  numero: number
  total: number
  /** Tema de la pregunta, debajo del número (en bloque, simulacro y fallos). */
  tema?: ReactNode
  elegida: Letra | null
  /** Enseña la correcta y la explicación. */
  corregida: boolean
  /** Se puede elegir (o cambiar) la respuesta. */
  editable: boolean
  marcada?: boolean
  onResponder?: (letra: Letra) => void
  /** Pie bajo las opciones (botones de la pregunta). */
  pie?: ReactNode
  /** id del título, para aria-labelledby. */
  tituloId?: string
}

export const PreguntaTestCard = forwardRef<HTMLHeadingElement, PreguntaTestProps>(function PreguntaTestCard(
  { pregunta, numero, total, tema, elegida, corregida, editable, marcada = false, onResponder, pie, tituloId },
  tituloRef,
) {
  const resultado = corregida ? veredicto(pregunta, elegida) : null
  const id = tituloId ?? `pregunta-${numero}`

  return (
    <article className="t-test" aria-labelledby={id} data-resultado={resultado ?? undefined}>
      <div className="t-cab">
        <h2 id={id} ref={tituloRef} tabIndex={-1} className="t-chip t-test-num outline-none">
          Pregunta {numero}
          <span className="t-test-de"> de {total}</span>
        </h2>
        {marcada && (
          <span className="t-test-marcada">
            <Flag {...ICONO} />
            Para revisar
          </span>
        )}
        {tema && <span className="t-test-tema">{tema}</span>}
      </div>

      <div className="t-test-enunciado tema-content prose max-w-none" dangerouslySetInnerHTML={{ __html: pregunta.enunciado }} />

      <ol className="t-test-opciones" aria-label="Opciones">
        {pregunta.opciones.map((o) => {
          const estado: EstadoOpcion | undefined = corregida
            ? o.letra === pregunta.respuesta
              ? o.letra === elegida
                ? 'acierto'
                : 'correcta'
              : o.letra === elegida
                ? 'fallo'
                : 'atenuada'
            : o.letra === elegida
              ? 'elegida'
              : undefined
          return (
            <li key={o.letra}>
              <button
                type="button"
                className="t-opcion"
                data-estado={estado}
                aria-disabled={!editable || undefined}
                aria-pressed={o.letra === elegida}
                onClick={() => {
                  if (editable) onResponder?.(o.letra)
                }}
              >
                <span className="t-opcion-texto">
                  <span className="t-opcion-letra">{o.letra})</span>{' '}
                  <span dangerouslySetInnerHTML={{ __html: o.html }} />
                </span>
                <MarcaOpcion estado={estado} />
              </button>
            </li>
          )
        })}
      </ol>

      {(resultado || pie) && (
        <div className="t-pregunta-pie">
          {resultado && (
            <p className="t-pregunta-resultado" role="status" data-resultado={resultado === 'acierto' ? 'acierto' : 'fallo'}>
              {resultado === 'acierto'
                ? '¡Correcto!'
                : resultado === 'blanco'
                  ? `En blanco: la correcta es la ${pregunta.respuesta}).`
                  : `No es esa: la correcta es la ${pregunta.respuesta}).`}
            </p>
          )}
          {pie}
        </div>
      )}

      {corregida && pregunta.explicacion.trim() && (
        <div className="t-explicacion">
          <div className="t-cab">
            <span className="t-chip">Explicación</span>
          </div>
          <div className="t-cuerpo tema-content prose max-w-none" dangerouslySetInnerHTML={{ __html: pregunta.explicacion }} />
        </div>
      )}
    </article>
  )
})
