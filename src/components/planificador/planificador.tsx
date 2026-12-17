'use client'

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Columns3, ListTodo } from 'lucide-react'
import { Aviso } from '@/components/aviso'
import { Button, buttonVariants } from '@/components/ui/button'
import { useLocalStorage } from '@/hooks/use-local-storage'
import { catalogoPlan } from '@/lib/planificador/catalogo'
import {
  diasDeLaSemana,
  finMes,
  finSemana,
  hoy as fechaDeHoy,
  inicioMes,
  inicioSemana,
  semanasDelMes,
  sumarDias,
  sumarMeses,
  textoLargo,
  textoSemana,
  tituloMes,
} from '@/lib/planificador/fechas'
import type { FechaISO } from '@/lib/planificador/tipos'
import { usePlan } from '@/lib/planificador/use-plan'
import type { OposicionSlug } from '@/lib/oposiciones'
import type { Temario } from '@/lib/temario'
import { cn } from '@/lib/utils'
import { PlanificadorProvider, usePlanificador, useSoltar, type PlanificadorCtx } from './contexto'
import { DialogosPlan, type Dialogo } from './dialogos'
import { PanelDia } from './panel-dia'
import { Rejilla } from './rejilla'
import { ResumenPlan } from './resumen-plan'

type Vista = 'mes' | 'semana' | 'agenda'

const VISTAS: Array<{ valor: Vista; etiqueta: string; Icono: typeof CalendarDays }> = [
  { valor: 'mes', etiqueta: 'Mes', Icono: CalendarDays },
  { valor: 'semana', etiqueta: 'Semana', Icono: Columns3 },
  { valor: 'agenda', etiqueta: 'Agenda', Icono: ListTodo },
]

const CLAVE_VISTA = 'planificador-vista'

/** ¿Pantalla de al menos 640 px? (en el HTML estático, sí). */
function useEsAncho(): boolean {
  return useSyncExternalStore(
    (aviso) => {
      const mq = window.matchMedia('(min-width: 40rem)')
      mq.addEventListener('change', aviso)
      return () => mq.removeEventListener('change', aviso)
    },
    () => window.matchMedia('(min-width: 40rem)').matches,
    () => true,
  )
}

/**
 * Calendario de estudio de una oposición: mes, semana y agenda (por defecto en
 * móvil), panel del día elegido, leyenda y resumen. Se monta con `key` por
 * oposición y cuenta (el estado del plan es de cada una).
 */
export function Planificador({
  oposicion,
  temario,
  userId,
}: {
  oposicion: OposicionSlug
  temario: Temario
  userId: string
}) {
  const [hoy] = useState(fechaDeHoy)
  const [seleccionado, setSeleccionado] = useState<FechaISO>(hoy)
  const esAncho = useEsAncho()
  const [vistaGuardada, setVista] = useLocalStorage<Vista | null>(CLAVE_VISTA, null)
  const vista: Vista = vistaGuardada ?? (esAncho ? 'mes' : 'agenda')
  const [arrastrando, setArrastrando] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState('')
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  const panel = useRef<HTMLHeadingElement>(null)

  const catalogo = useMemo(() => catalogoPlan(oposicion, temario), [oposicion, temario])

  // Lo que se ve y lo que hace falta para el resumen (mes y semana del día elegido).
  const semanas = useMemo(() => semanasDelMes(seleccionado), [seleccionado])
  const desde = vista === 'mes' ? semanas[0][0] : minimo(inicioMes(seleccionado), inicioSemana(seleccionado))
  const hasta = vista === 'mes' ? semanas[semanas.length - 1][6] : maximo(finMes(seleccionado), finSemana(seleccionado))
  const plan = usePlan(temario.oposicion.id, userId, desde, hasta)

  const anunciar = useCallback((texto: string) => {
    // Vaciar y volver a poner hace que se lea aunque el texto se repita.
    setMensaje('')
    window.setTimeout(() => setMensaje(texto), 50)
  }, [])

  const ctx: PlanificadorCtx = {
    oposicion,
    plan,
    catalogo,
    hoy,
    seleccionado,
    seleccionar: setSeleccionado,
    arrastrando,
    setArrastrando,
    anunciar,
    abrirMover: (id) => setDialogo({ tipo: 'mover', id }),
    abrirEditar: (id) => setDialogo({ tipo: 'editar', id }),
  }

  const paso = vista === 'mes' ? 'mes' : 'semana'
  const anterior = () => setSeleccionado(paso === 'mes' ? sumarMeses(seleccionado, -1) : sumarDias(seleccionado, -7))
  const siguiente = () => setSeleccionado(paso === 'mes' ? sumarMeses(seleccionado, 1) : sumarDias(seleccionado, 7))
  const titulo = vista === 'mes' ? tituloMes(seleccionado) : `Semana ${textoSemana(seleccionado)}`

  return (
    <PlanificadorProvider value={ctx}>
      {/* Barra fija: navegación, vista y leyenda. */}
      <div className="z-20 sm:sticky sm:top-[var(--nav-height,4rem)] -mx-4 border-b border-input/30 bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-1">
            <BotonPaso
              direccion={-1}
              etiqueta={paso === 'mes' ? 'Mes anterior' : 'Semana anterior'}
              onClick={anterior}
              soltarDias={paso === 'semana' ? -7 : null}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setSeleccionado(hoy)}
              aria-label={`Hoy, ${textoLargo(hoy)}`}
            >
              Hoy
            </Button>
            <BotonPaso
              direccion={1}
              etiqueta={paso === 'mes' ? 'Mes siguiente' : 'Semana siguiente'}
              onClick={siguiente}
              soltarDias={paso === 'semana' ? 7 : null}
            />
          </div>
          <h2
            id="titulo-periodo"
            className="min-w-0 font-heading text-lg leading-tight font-extrabold text-titulo first-letter:uppercase sm:text-xl"
            aria-live="polite"
          >
            {titulo}
          </h2>
          <div
            className="ml-auto inline-flex rounded-lg border border-input/60 p-0.5"
            role="group"
            aria-label="Vista del calendario"
          >
            {VISTAS.map(({ valor, etiqueta, Icono }) => (
              <button
                key={valor}
                type="button"
                aria-pressed={vista === valor}
                onClick={() => setVista(valor)}
                className={cn(
                  buttonVariants({ variant: 'ghost', size: 'sm' }),
                  'h-7 gap-1 px-2 sm:px-2.5',
                  vista === valor &&
                    'bg-marino text-white hover:bg-marino hover:text-white dark:bg-ambar dark:text-marino-profundo dark:hover:bg-ambar dark:hover:text-marino-profundo',
                )}
              >
                <Icono aria-hidden="true" />
                {etiqueta}
              </button>
            ))}
          </div>
        </div>
        <Leyenda />
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {mensaje}
      </p>

      {plan.errorCarga && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-destructive/50 px-4 py-3 text-sm">
          <span>No se ha podido cargar el planificador: {plan.errorCarga}</span>
          <Button type="button" size="sm" variant="outline" onClick={plan.recargar}>
            Reintentar
          </Button>
        </div>
      )}

      <div className="mt-5" aria-busy={!plan.listo}>
        {!plan.listo && !plan.errorCarga && (
          <p className="sr-only" role="status">
            Cargando el planificador…
          </p>
        )}
        {vista === 'agenda' ? (
          <Agenda />
        ) : (
          <div className={cn('grid gap-5', vista === 'mes' && 'xl:grid-cols-[minmax(0,1fr)_22rem]')}>
            <div className="min-w-0">
              <Rejilla
                semanas={vista === 'mes' ? semanas : [diasDeLaSemana(seleccionado)]}
                mesVisible={vista === 'mes' ? seleccionado.slice(0, 7) : null}
                variante={vista}
                etiqueta={vista === 'mes' ? `Calendario de ${tituloMes(seleccionado)}` : `Semana ${textoSemana(seleccionado)}`}
                onIrAlPanel={() => panel.current?.focus()}
              />
              <p className="mt-2 hidden text-xs text-muted-foreground lg:block">
                Arrastra un elemento a otro día para moverlo. Con el teclado: flechas para cambiar de día,
                Intro para ir a sus elementos y «Mover a…».
              </p>
            </div>
            <div className={cn('min-w-0', vista === 'mes' && 'xl:sticky xl:top-[calc(var(--nav-height,4rem)+7.5rem)] xl:self-start')}>
              <PanelDia key={seleccionado} ref={panel} fecha={seleccionado} variante="panel" />
            </div>
          </div>
        )}
      </div>

      <ResumenPlan mes={seleccionado} />

      <DialogosPlan dialogo={dialogo} onCerrar={() => setDialogo(null)} />
    </PlanificadorProvider>
  )
}

function minimo(a: FechaISO, b: FechaISO) {
  return a < b ? a : b
}
function maximo(a: FechaISO, b: FechaISO) {
  return a > b ? a : b
}

/** Anterior/siguiente. En la vista de semana, soltar un elemento encima lo mueve ±7 días. */
function BotonPaso({
  direccion,
  etiqueta,
  onClick,
  soltarDias,
}: {
  direccion: 1 | -1
  etiqueta: string
  onClick: () => void
  soltarDias: number | null
}) {
  const { plan } = usePlanificador()
  const { encima, manejadores } = useSoltar((id) => {
    const e = plan.elementos.find((x) => x.id === id)
    return e && soltarDias !== null ? sumarDias(e.fecha, soltarDias) : null
  })
  const Icono = direccion === 1 ? ChevronRight : ChevronLeft
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={onClick}
      aria-label={etiqueta}
      title={soltarDias !== null ? `${etiqueta} (suelta aquí un elemento para moverlo una semana)` : etiqueta}
      data-soltar={encima}
      {...(soltarDias !== null ? manejadores : {})}
      className="plan-dia"
    >
      <Icono aria-hidden="true" />
    </Button>
  )
}

/** Leyenda de colores, siempre a la vista (fija con la barra desde 640 px). */
function Leyenda() {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem]">
      <span className="sr-only">Leyenda: </span>
      <span data-clase="general" className="inline-flex items-center gap-1.5">
        <span className="plan-insignia h-3.5 w-5" aria-hidden="true" />
        <span>
          <strong className="font-semibold">Azul:</strong> temas generales
        </span>
      </span>
      <span data-clase="especifico" className="inline-flex items-center gap-1.5">
        <span className="plan-insignia h-3.5 w-5" aria-hidden="true" />
        <span>
          <strong className="font-semibold">Rojo:</strong> temas específicos
        </span>
      </span>
      <span data-clase="libre" className="inline-flex items-center gap-1.5">
        <span className="plan-insignia h-3.5 w-5" aria-hidden="true" />
        <span>
          <strong className="font-semibold">Gris:</strong> texto libre
        </span>
      </span>
    </p>
  )
}

/** Agenda: los siete días de la semana del día elegido, uno debajo de otro. */
function Agenda() {
  const { seleccionado } = usePlanificador()
  const dias = diasDeLaSemana(seleccionado)
  return (
    <section aria-labelledby="titulo-periodo" className="space-y-3">
      {dias.map((fecha) => (
        <PanelDia key={fecha} fecha={fecha} variante="agenda" />
      ))}
    </section>
  )
}

/** Mensaje de la página cuando el temario no tiene temas. */
export function PlanificadorSinTemas() {
  return (
    <Aviso titulo="Todavía no hay temas">
      <p>El temario de esta oposición aún no está publicado, así que no hay temas que planificar.</p>
    </Aviso>
  )
}
