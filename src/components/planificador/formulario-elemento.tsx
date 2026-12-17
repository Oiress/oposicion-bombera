'use client'

import { useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CLASE_LABEL } from '@/lib/planificador/clasificacion'
import { buscarTemas } from '@/lib/planificador/catalogo'
import { LIMITES_PLAN } from '@/lib/planificador/tipos'
import { cn } from '@/lib/utils'
import { usePlanificador } from './contexto'

export interface DatosElemento {
  tema_id: number | null
  texto: string | null
  nota: string | null
}

type Tipo = 'tema' | 'libre'

/**
 * Formulario para añadir o editar un elemento: un tema del temario (buscador
 * con los temas agrupados por bloque, en su color) o un texto libre, y una
 * nota opcional. Al añadir, se queda abierto y vacío para seguir añadiendo al
 * mismo día.
 */
export function FormularioElemento({
  modo,
  inicial,
  onGuardar,
  onCancelar,
  textoBoton,
}: {
  modo: 'anadir' | 'editar'
  inicial?: DatosElemento
  onGuardar: (datos: DatosElemento) => void
  onCancelar?: () => void
  textoBoton?: string
}) {
  const { catalogo } = usePlanificador()
  const id = useId()
  const [tipo, setTipo] = useState<Tipo>(inicial && inicial.tema_id === null ? 'libre' : 'tema')
  const [consulta, setConsulta] = useState('')
  const [temaId, setTemaId] = useState<number | null>(inicial?.tema_id ?? null)
  const [texto, setTexto] = useState(inicial?.tema_id === null ? (inicial?.texto ?? '') : '')
  const [nota, setNota] = useState(inicial?.nota ?? '')
  const [error, setError] = useState<string | null>(null)
  const [estado, setEstado] = useState('')
  const buscador = useRef<HTMLInputElement>(null)
  const campoTexto = useRef<HTMLInputElement>(null)

  const resultados = useMemo(() => buscarTemas(catalogo, consulta), [catalogo, consulta])
  const temaElegido = temaId !== null ? catalogo.temas.get(temaId) : undefined
  // Si el tema elegido no sale en la búsqueda, se enseña igualmente arriba.
  const elegidoOculto = temaElegido && !resultados.some((b) => b.temas.some((t) => t.id === temaElegido.id))

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    const notaLimpia = nota.trim() || null
    if (tipo === 'tema') {
      if (temaId === null) {
        setError('Elige un tema de la lista.')
        buscador.current?.focus()
        return
      }
      onGuardar({ tema_id: temaId, texto: null, nota: notaLimpia })
      if (modo === 'anadir') setEstado(`Añadido: ${temaElegido?.titulo ?? 'tema'}.`)
    } else {
      const limpio = texto.trim()
      if (!limpio) {
        setError('Escribe qué quieres planificar.')
        campoTexto.current?.focus()
        return
      }
      onGuardar({ tema_id: null, texto: limpio, nota: notaLimpia })
      if (modo === 'anadir') setEstado(`Añadido: ${limpio}.`)
    }
    setError(null)
    if (modo === 'anadir') {
      setTemaId(null)
      setConsulta('')
      setTexto('')
      setNota('')
      ;(tipo === 'tema' ? buscador : campoTexto).current?.focus()
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate aria-describedby={error ? `${id}-error` : undefined}>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Qué quieres planificar</legend>
        <div className="inline-flex rounded-lg border border-input/60 p-0.5" role="radiogroup" aria-label="Tipo de elemento">
          {(
            [
              ['tema', 'Tema del temario'],
              ['libre', 'Texto libre'],
            ] as const
          ).map(([valor, etiqueta]) => (
            <label
              key={valor}
              className={cn(
                'cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/60',
                tipo === valor ? 'bg-marino text-white dark:bg-ambar dark:text-marino-profundo' : 'text-foreground hover:bg-muted',
              )}
            >
              <input
                type="radio"
                name={`${id}-tipo`}
                value={valor}
                checked={tipo === valor}
                onChange={() => {
                  setTipo(valor)
                  setError(null)
                }}
                className="sr-only"
              />
              {etiqueta}
            </label>
          ))}
        </div>
      </fieldset>

      {tipo === 'tema' ? (
        <div className="space-y-2">
          <Label htmlFor={`${id}-buscar`}>Buscar tema</Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={buscador}
              id={`${id}-buscar`}
              type="search"
              value={consulta}
              onChange={(e) => setConsulta(e.target.value)}
              placeholder="Título, bloque o número"
              autoComplete="off"
              className="pl-8"
              aria-controls={`${id}-temas`}
            />
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {temaElegido
              ? `Elegido: tema ${temaElegido.numero}, ${temaElegido.titulo} (${CLASE_LABEL[temaElegido.clase].toLowerCase()}).`
              : textoCuantos(resultados.reduce((n, b) => n + b.temas.length, 0))}
          </p>
          <div
            id={`${id}-temas`}
            role="radiogroup"
            aria-label="Temas"
            className="max-h-72 overflow-y-auto rounded-md border border-input/50 bg-card"
          >
            {elegidoOculto && temaElegido && (
              <OpcionTema
                nombre={`${id}-tema`}
                tema={temaElegido}
                elegido
                onElegir={() => undefined}
              />
            )}
            {resultados.length === 0 && (
              <p className="px-3 py-4 text-sm text-muted-foreground">Ningún tema coincide con la búsqueda.</p>
            )}
            {resultados.map((bloque) => (
              <div key={bloque.id} role="group" aria-labelledby={`${id}-b-${bloque.id}`} data-clase={bloque.clase}>
                <p
                  id={`${id}-b-${bloque.id}`}
                  className="sticky top-0 z-[1] flex items-center gap-2 border-b border-input/30 bg-card/95 px-3 py-1.5 text-[0.75rem] font-bold tracking-[0.02em] uppercase backdrop-blur"
                >
                  <span className="plan-punto size-2.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 truncate">{bloque.titulo}</span>
                  <span className="ml-auto shrink-0 font-medium tracking-normal text-muted-foreground normal-case">
                    {bloque.clase === 'general' ? 'General' : 'Específico'}
                  </span>
                </p>
                {bloque.temas.map((tema) => (
                  <OpcionTema
                    key={tema.id}
                    nombre={`${id}-tema`}
                    tema={tema}
                    elegido={tema.id === temaId}
                    onElegir={() => {
                      setTemaId(tema.id)
                      setError(null)
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-texto`}>Texto</Label>
          <Input
            ref={campoTexto}
            id={`${id}-texto`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={LIMITES_PLAN.texto}
            placeholder="Por ejemplo: Simulacro, Natación, Repaso de leyes…"
            aria-invalid={!!error && tipo === 'libre'}
          />
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={`${id}-nota`}>
          Nota <span className="font-normal text-muted-foreground">(opcional)</span>
        </Label>
        <Textarea
          id={`${id}-nota`}
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          maxLength={LIMITES_PLAN.nota}
          rows={2}
          placeholder="Apartados, páginas, objetivo…"
        />
      </div>

      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <p className="sr-only" role="status">
        {estado}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="bg-acento text-acento-foreground hover:bg-acento/90">
          {textoBoton ?? (modo === 'anadir' ? 'Añadir' : 'Guardar')}
        </Button>
        {onCancelar && (
          <Button type="button" variant="outline" onClick={onCancelar}>
            {modo === 'anadir' ? 'Cerrar' : 'Cancelar'}
          </Button>
        )}
      </div>
    </form>
  )
}

function textoCuantos(n: number): string {
  return n === 1 ? '1 tema en la lista.' : `${n} temas en la lista.`
}

function OpcionTema({
  nombre,
  tema,
  elegido,
  onElegir,
}: {
  nombre: string
  tema: { id: number; numero: number; titulo: string; clase: 'general' | 'especifico' }
  elegido: boolean
  onElegir: () => void
}) {
  return (
    <label
      data-clase={tema.clase}
      className={cn(
        'flex cursor-pointer items-start gap-2 px-3 py-1.5 text-sm has-[:focus-visible]:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ring',
        elegido ? 'plan-elemento font-semibold' : 'hover:bg-muted',
      )}
    >
      <input type="radio" name={nombre} value={tema.id} checked={elegido} onChange={onElegir} className="sr-only" />
      <span className="plan-insignia mt-0.5 inline-flex h-5 min-w-7 items-center justify-center px-1 text-[0.75rem]" aria-hidden="true">
        T{tema.numero}
      </span>
      <span className="min-w-0">
        <span className="sr-only">Tema {tema.numero}: </span>
        {tema.titulo}
      </span>
    </label>
  )
}
