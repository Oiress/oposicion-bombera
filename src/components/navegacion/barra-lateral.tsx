'use client'

import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useLocalStorage } from '@/hooks/use-local-storage'
import type { OposicionSlug } from '@/lib/oposiciones'
import {
  ENLACES_GENERALES,
  esVisorTema,
  hrefSeccion,
  seccionActiva,
  seccionesDe,
  type Seccion,
} from '@/lib/secciones'
import { cn } from '@/lib/utils'
import { ConAyuda } from './con-ayuda'
import {
  CLAVE_PLEGADA,
  CLAVE_PLEGADA_VISOR,
  ID_BARRA,
  ID_BOTON_MENU,
  ID_CAJON,
  useCajonSecciones,
} from './estado'
import { SelectorOposicionBarra } from './selector-oposicion-barra'

/** Mismo corte que `lg` de Tailwind: por encima, barra fija; por debajo, cajón. */
const ESCRITORIO = '(min-width: 64rem)'

/**
 * Por debajo de `xl` (1280 px), en el visor la barra se queda plegada: con
 * ella desplegada (240 px) y el índice y el resumen abiertos, a 1024 px la
 * columna del tema se quedaba en ~184 px y el texto se salía.
 */
const VISOR_ESTRECHO = '(max-width: 79.99rem)'

function suscribirVisorEstrecho(avisar: () => void) {
  const mq = window.matchMedia(VISOR_ESTRECHO)
  mq.addEventListener('change', avisar)
  return () => mq.removeEventListener('change', avisar)
}

function useVisorEstrecho(): boolean {
  return useSyncExternalStore(
    suscribirVisorEstrecho,
    () => window.matchMedia(VISOR_ESTRECHO).matches,
    () => false,
  )
}

/**
 * Barra lateral de secciones de una oposición.
 * - Escritorio (≥ 1024 px): fija a la izquierda, desplegada (240 px) o plegada
 *   en un carril de 60 px con texto de ayuda. Se recuerda en el navegador, por
 *   separado para el visor del tema, donde empieza plegada (y por debajo de
 *   1280 px no se despliega: ver VISOR_ESTRECHO).
 * - Móvil y tableta: cajón que abre el botón de menú de la barra superior.
 */
export function BarraLateral({ oposicion }: { oposicion: OposicionSlug }) {
  const pathname = usePathname() ?? `/${oposicion}/`
  const enVisor = esVisorTema(pathname, oposicion)
  const [plegadaGeneral, setPlegadaGeneral] = useLocalStorage(CLAVE_PLEGADA, false)
  const [plegadaVisor, setPlegadaVisor] = useLocalStorage(CLAVE_PLEGADA_VISOR, true)
  const visorEstrecho = useVisorEstrecho()
  const plegadaForzada = enVisor && visorEstrecho
  const plegada = enVisor ? plegadaVisor || plegadaForzada : plegadaGeneral
  // Sin animación al cargar (el valor guardado llega tras hidratar): solo
  // cuando se pliega o despliega a mano.
  const [animar, setAnimar] = useState(false)

  const abiertoEn = useCajonSecciones((s) => s.abiertoEn)
  const cerrar = useCajonSecciones((s) => s.cerrar)
  const cajonAbierto = abiertoEn === pathname

  // Si la ventana pasa a escritorio con el cajón abierto, se cierra.
  useEffect(() => {
    const mq = window.matchMedia(ESCRITORIO)
    const alCambiar = () => {
      if (mq.matches) cerrar()
    }
    mq.addEventListener('change', alCambiar)
    return () => mq.removeEventListener('change', alCambiar)
  }, [cerrar])

  function alternar() {
    setAnimar(true)
    if (enVisor) setPlegadaVisor(!plegada)
    else setPlegadaGeneral(!plegada)
  }

  return (
    <TooltipProvider delay={300}>
      <div
        id={ID_BARRA}
        className={cn(
          'sticky top-[var(--nav-height,4rem)] z-20 hidden h-[calc(100vh-var(--nav-height,4rem))] shrink-0 self-start overflow-hidden',
          'border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:block',
          plegada ? 'w-[60px]' : 'w-60',
          animar && 'transition-[width] duration-200 ease-out motion-reduce:transition-none',
        )}
      >
        <ContenidoBarra
          oposicion={oposicion}
          pathname={pathname}
          plegada={plegada}
          pie={plegadaForzada ? undefined : <BotonPlegar plegada={plegada} onClick={alternar} />}
        />
      </div>

      <Sheet
        open={cajonAbierto}
        onOpenChange={(abierto) => {
          if (!abierto) cerrar()
        }}
      >
        <SheetContent
          side="left"
          id={ID_CAJON}
          finalFocus={() => document.getElementById(ID_BOTON_MENU)}
          className="gap-0 bg-sidebar p-0 text-sidebar-foreground motion-reduce:transition-none data-[side=left]:w-72 data-[side=left]:max-w-[85vw] lg:hidden"
        >
          <SheetTitle className="sr-only">Secciones</SheetTitle>
          <ContenidoBarra
            oposicion={oposicion}
            pathname={pathname}
            plegada={false}
            enCajon
            onNavegar={cerrar}
          />
        </SheetContent>
      </Sheet>
    </TooltipProvider>
  )
}

function ContenidoBarra({
  oposicion,
  pathname,
  plegada,
  enCajon = false,
  onNavegar,
  pie,
}: {
  oposicion: OposicionSlug
  pathname: string
  plegada: boolean
  enCajon?: boolean
  onNavegar?: () => void
  pie?: ReactElement
}) {
  const activa = seccionActiva(pathname, oposicion)

  return (
    <div className="flex h-full flex-col">
      {/* En el cajón, hueco a la derecha para el botón de cerrar. */}
      <div className={cn('p-2', plegada && 'flex justify-center', enCajon && 'pr-12')}>
        <SelectorOposicionBarra oposicion={oposicion} plegada={plegada} onNavegar={onNavegar} />
      </div>
      <div className="mx-3 h-px shrink-0 bg-sidebar-border" aria-hidden="true" />

      <nav aria-label="Secciones" className="flex min-h-0 flex-1 flex-col">
        <ul className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
          {seccionesDe(oposicion).map((s) => (
            <li key={s.id}>
              <EnlaceSeccion
                seccion={s}
                href={hrefSeccion(oposicion, s)}
                oposicion={oposicion}
                activa={activa?.id === s.id}
                plegada={plegada}
                onNavegar={onNavegar}
              />
            </li>
          ))}
        </ul>
        <ul className="flex shrink-0 flex-col gap-1 border-t border-sidebar-border p-2">
          {ENLACES_GENERALES.map((e) => (
            <li key={e.id}>
              <EnlaceBarra
                href={e.href}
                etiqueta={e.etiqueta}
                Icono={e.Icono}
                plegada={plegada}
                onNavegar={onNavegar}
              />
            </li>
          ))}
        </ul>
      </nav>

      {pie && <div className="shrink-0 border-t border-sidebar-border p-2">{pie}</div>}
    </div>
  )
}

const ITEM = cn(
  'relative flex h-10 items-center gap-3 rounded-md text-sm font-medium outline-none',
  'text-sidebar-foreground/85 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
  'focus-visible:ring-3 focus-visible:ring-sidebar-ring motion-reduce:transition-none',
)

function EnlaceSeccion({
  seccion,
  href,
  oposicion,
  activa,
  plegada,
  onNavegar,
}: {
  seccion: Seccion
  href: string
  oposicion: OposicionSlug
  activa: boolean
  plegada: boolean
  onNavegar?: () => void
}) {
  const { Contador } = seccion
  return (
    <EnlaceBarra
      href={href}
      etiqueta={seccion.etiqueta}
      Icono={seccion.Icono}
      plegada={plegada}
      activa={activa}
      onNavegar={onNavegar}
      contador={
        Contador && (
          <span
            className={cn(
              'rounded-full bg-acento font-heading font-black text-acento-foreground tabular-nums empty:hidden',
              plegada
                ? 'absolute top-0.5 right-0.5 min-w-4 px-1 text-center text-[0.625rem] leading-4'
                : 'ml-auto min-w-5 px-1.5 text-center text-xs leading-5',
            )}
          >
            <Contador oposicion={oposicion} />
          </span>
        )
      }
    />
  )
}

function EnlaceBarra({
  href,
  etiqueta,
  Icono,
  plegada,
  activa = false,
  contador,
  onNavegar,
}: {
  href: string
  etiqueta: string
  Icono: Seccion['Icono']
  plegada: boolean
  activa?: boolean
  contador?: React.ReactNode
  onNavegar?: () => void
}) {
  const enlace = (
    <Link
      href={href}
      aria-current={activa ? 'page' : undefined}
      onClick={onNavegar}
      className={cn(
        ITEM,
        plegada ? 'mx-auto w-11 justify-center' : 'px-3',
        activa &&
          'bg-sidebar-accent font-semibold text-sidebar-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-full before:bg-acento',
      )}
    >
      <Icono className={cn('size-5 shrink-0', activa ? 'text-acento-texto' : 'opacity-80')} aria-hidden="true" />
      <span className={plegada ? 'sr-only' : 'truncate'}>{etiqueta}</span>
      {contador}
    </Link>
  )
  return (
    <ConAyuda texto={etiqueta} activa={plegada}>
      {enlace}
    </ConAyuda>
  )
}

function BotonPlegar({ plegada, onClick }: { plegada: boolean; onClick: () => void }) {
  const Icono = plegada ? PanelLeftOpen : PanelLeftClose
  const boton = (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={!plegada}
      aria-controls={ID_BARRA}
      aria-label={plegada ? 'Desplegar la barra de secciones' : undefined}
      className={cn(ITEM, 'w-full text-muted-foreground', plegada ? 'mx-auto w-11 justify-center' : 'px-3')}
    >
      <Icono className="size-5 shrink-0" aria-hidden="true" />
      {!plegada && <span className="truncate">Plegar barra</span>}
    </button>
  )
  return (
    <ConAyuda texto="Desplegar barra" activa={plegada}>
      {boton}
    </ConAyuda>
  )
}
