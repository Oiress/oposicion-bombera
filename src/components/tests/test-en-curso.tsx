'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eraser, Flag, Timer } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import type { TestEnCurso } from '@/lib/tests/en-curso'
import { formatoReloj, veredicto } from '@/lib/tests/nota'
import { esLetra, LETRAS, type Letra, type PreguntaTest } from '@/lib/tests/tipos'
import type { TemaResumen } from '@/lib/temario'
import { cn } from '@/lib/utils'
import { Cuadricula, LeyendaCuadricula, type Casilla } from './cuadricula'
import { ACCION_PRINCIPAL, ACCION_SECUNDARIA } from './estilos'
import { PreguntaTestCard } from './pregunta-test'

export type MotivoFin = 'usuario' | 'tiempo'

interface TestEnCursoProps {
  estado: TestEnCurso
  preguntas: PreguntaTest[]
  temaDe: Map<string, TemaResumen>
  /** Enseña el tema de cada pregunta (bloque, simulacro, fallos). */
  conTema: boolean
  onCambio: (estado: TestEnCurso) => void
  onTerminar: (motivo: MotivoFin) => void
}


function esCampoDeTexto(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/**
 * Un test en marcha: una pregunta por pantalla, cuadrícula para saltar,
 * reloj (cuenta atrás en el simulacro) y teclado: a–d o 1–4 para responder,
 * flechas para moverse.
 */
export function TestEnCursoView({ estado, preguntas, temaDe, conTema, onCambio, onTerminar }: TestEnCursoProps) {
  const [ahora, setAhora] = useState(() => Date.now())
  const [confirmar, setConfirmar] = useState(false)
  const tituloRef = useRef<HTMLHeadingElement>(null)
  const moverFoco = useRef(false)

  const total = preguntas.length
  const actual = Math.min(estado.actual, total - 1)
  const pregunta = preguntas[actual]
  const alMomento = estado.correccion === 'momento'
  const elegida = estado.respuestas[pregunta.id] ?? null
  const corregida = alMomento && elegida !== null
  const marcadas = new Set(estado.marcadas)
  const respondidas = preguntas.filter((p) => estado.respuestas[p.id]).length
  const enBlanco = total - respondidas

  const segundos = estado.limite ? Math.max(0, (estado.limite - ahora) / 1000) : (ahora - estado.inicio) / 1000
  const pocoTiempo = estado.limite !== null && segundos <= 5 * 60

  // Reloj y fin por tiempo.
  const tic = useEffectEvent(() => {
    const t = Date.now()
    setAhora(t)
    if (estado.limite !== null && t >= estado.limite) onTerminar('tiempo')
  })
  useEffect(() => {
    const id = window.setInterval(tic, 1000)
    return () => window.clearInterval(id)
  }, [])

  // Al cambiar de pregunta, el foco va a su número (para lector de pantalla y
  // para que el teclado siga en la pregunta nueva).
  useEffect(() => {
    if (!moverFoco.current) return
    moverFoco.current = false
    tituloRef.current?.focus({ preventScroll: true })
    const card = tituloRef.current?.closest('article')
    if (card && card.getBoundingClientRect().top < 120) card.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [actual])

  function cambiar(parcial: Partial<TestEnCurso>) {
    onCambio({ ...estado, ...parcial })
  }

  function ir(indice: number) {
    if (indice < 0 || indice >= total || indice === actual) return
    moverFoco.current = true
    cambiar({ actual: indice })
  }

  function responder(letra: Letra) {
    if (corregida) return
    const nueva = elegida === letra && !alMomento ? null : letra
    cambiar({ respuestas: { ...estado.respuestas, [pregunta.id]: nueva } })
  }

  function dejarEnBlanco() {
    if (corregida || elegida === null) return
    cambiar({ respuestas: { ...estado.respuestas, [pregunta.id]: null } })
  }

  function marcar() {
    const set = new Set(estado.marcadas)
    if (set.has(pregunta.id)) set.delete(pregunta.id)
    else set.add(pregunta.id)
    cambiar({ marcadas: [...set] })
  }

  // Teclado
  const tecla = useEffectEvent((e: KeyboardEvent) => {
    if (confirmar || e.ctrlKey || e.metaKey || e.altKey || esCampoDeTexto(e.target)) return
    if (document.querySelector('[role="dialog"]')) return
    const k = e.key.toLowerCase()
    if (esLetra(k)) {
      e.preventDefault()
      responder(k)
    } else if (/^[1-4]$/.test(k)) {
      e.preventDefault()
      responder(LETRAS[Number(k) - 1])
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      ir(actual + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      ir(actual - 1)
    }
  })
  useEffect(() => {
    const handler = (e: KeyboardEvent) => tecla(e)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const casillas: Casilla[] = preguntas.map((p) => {
    const r = estado.respuestas[p.id] ?? null
    const v = alMomento && r ? veredicto(p, r) : null
    return {
      estado: v === 'acierto' ? 'acierto' : v === 'error' ? 'error' : r ? 'respondida' : 'blanco',
      marcada: marcadas.has(p.id),
    }
  })

  const tema = temaDe.get(pregunta.id)
  const ultima = actual === total - 1

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      {/* Barra del test, pegada bajo la barra superior (4rem). */}
      <div className="sticky top-16 z-30 border-b border-border bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/85">
        <div className="container mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-sm font-extrabold text-titulo">{estado.titulo}</p>
            <p className="text-xs text-muted-foreground">
              <span className="tabular-nums">{respondidas}</span> de <span className="tabular-nums">{total}</span> respondidas
              {marcadas.size > 0 && <span className="hidden min-[26rem]:inline"> · {marcadas.size} para revisar</span>}
            </p>
          </div>
          <p
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-heading text-base font-black tabular-nums',
              pocoTiempo ? 'bg-[var(--ojo)] text-[var(--ojo-fg)]' : 'text-foreground',
            )}
            aria-label={estado.limite ? `Tiempo restante: ${formatoReloj(segundos)}` : `Tiempo: ${formatoReloj(segundos)}`}
            role="timer"
          >
            <Timer className="size-4" aria-hidden="true" />
            {formatoReloj(segundos)}
          </p>
          <button type="button" className={cn(ACCION_PRINCIPAL, 'h-9 px-3')} onClick={() => setConfirmar(true)}>
            Terminar
          </button>
        </div>
        <div className="h-1 bg-muted" aria-hidden="true">
          <div className="h-full bg-acento transition-[width]" style={{ width: `${(respondidas / total) * 100}%` }} />
        </div>
      </div>

      <div
        data-oposicion={estado.oposicion}
        className="container mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-6 px-3 py-5 sm:px-4 sm:py-6 lg:grid-cols-[minmax(0,1fr)_17rem]"
      >
        <div className="min-w-0">
          <PreguntaTestCard
            ref={tituloRef}
            pregunta={pregunta}
            numero={actual + 1}
            total={total}
            tema={conTema && tema ? `Tema ${tema.numero} · ${tema.titulo}` : undefined}
            elegida={elegida}
            corregida={corregida}
            editable={!corregida}
            marcada={marcadas.has(pregunta.id)}
            onResponder={responder}
            pie={
              <div className="ml-auto flex flex-wrap gap-2">
                {!alMomento && elegida !== null && (
                  <button type="button" className="t-pregunta-repetir" onClick={dejarEnBlanco}>
                    <Eraser aria-hidden="true" />
                    Dejar en blanco
                  </button>
                )}
                <button type="button" className="t-pregunta-repetir" onClick={marcar} aria-pressed={marcadas.has(pregunta.id)}>
                  <Flag aria-hidden="true" />
                  {marcadas.has(pregunta.id) ? 'Quitar marca' : 'Marcar para revisar'}
                </button>
              </div>
            }
          />

          <nav aria-label="Moverse entre preguntas" className="mt-4 flex items-center justify-between gap-3">
            <button type="button" className={ACCION_SECUNDARIA} onClick={() => ir(actual - 1)} disabled={actual === 0}>
              <ChevronLeft aria-hidden="true" />
              Anterior
            </button>
            {ultima ? (
              <button type="button" className={ACCION_PRINCIPAL} onClick={() => setConfirmar(true)}>
                {alMomento ? 'Ver resultado' : 'Terminar y corregir'}
              </button>
            ) : (
              <button type="button" className={ACCION_SECUNDARIA} onClick={() => ir(actual + 1)}>
                Siguiente
                <ChevronRight aria-hidden="true" />
              </button>
            )}
          </nav>
          <p className="mt-4 hidden text-xs text-muted-foreground sm:block">
            Teclado: <kbd className="font-sans font-semibold">a</kbd>–<kbd className="font-sans font-semibold">d</kbd> o{' '}
            <kbd className="font-sans font-semibold">1</kbd>–<kbd className="font-sans font-semibold">4</kbd> para responder
            {!alMomento && ' (otra vez para quitarla)'} y <kbd className="font-sans font-semibold">←</kbd>{' '}
            <kbd className="font-sans font-semibold">→</kbd> para moverte.
          </p>
        </div>

        <aside aria-labelledby="titulo-cuadricula" className="min-w-0 lg:sticky lg:top-36 lg:self-start">
          <div className="rounded-xl border border-border bg-card p-4">
            <h2 id="titulo-cuadricula" className="mb-3 font-heading text-sm font-black tracking-[0.04em] text-titulo uppercase">
              Preguntas
            </h2>
            <Cuadricula casillas={casillas} actual={actual} onIr={ir} />
            <div className="mt-3">
              <LeyendaCuadricula conCorreccion={alMomento} />
            </div>
          </div>
        </aside>
      </div>

      <Dialog open={confirmar} onOpenChange={setConfirmar}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle className="font-heading text-lg font-extrabold text-titulo">
            {alMomento ? '¿Terminar el test?' : '¿Terminar y corregir?'}
          </DialogTitle>
          <DialogDescription render={<div />} className="space-y-2 text-sm text-muted-foreground">
            <p>
              Has respondido <strong className="text-foreground">{respondidas}</strong> de {total}.
              {enBlanco > 0 && (
                <>
                  {' '}
                  Quedan <strong className="text-foreground">{enBlanco}</strong> en blanco: no restan.
                </>
              )}
            </p>
            {marcadas.size > 0 && (
              <p>
                Tienes <strong className="text-foreground">{marcadas.size}</strong> marcadas para revisar.
              </p>
            )}
            <p>Cada error resta un tercio de acierto (netas = aciertos − errores / 3).</p>
          </DialogDescription>
          <DialogFooter>
            <button type="button" className={ACCION_SECUNDARIA} onClick={() => setConfirmar(false)}>
              Seguir con el test
            </button>
            <button
              type="button"
              className={ACCION_PRINCIPAL}
              onClick={() => {
                setConfirmar(false)
                onTerminar('usuario')
              }}
            >
              {alMomento ? 'Ver resultado' : 'Corregir ahora'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
