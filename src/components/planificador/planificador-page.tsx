'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Aviso } from '@/components/aviso'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { Pie } from '@/components/identidad/pie'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { buttonVariants } from '@/components/ui/button'
import { useSession } from '@/lib/auth/session'
import type { OposicionInfo } from '@/lib/oposiciones'
import { useTemario } from '@/lib/use-temario'
import { cn } from '@/lib/utils'
import { Planificador, PlanificadorSinTemas } from './planificador'

const ACCION_PRINCIPAL = cn(buttonVariants(), 'bg-acento text-acento-foreground [a]:hover:bg-acento/90 hover:bg-acento/90')

/** /<oposicion>/planificador/: calendario de estudio. Todo se carga en el navegador. */
export function PlanificadorPage({ oposicion }: { oposicion: OposicionInfo }) {
  const [reload, setReload] = useState(0)
  const session = useSession()
  const temarioState = useTemario(oposicion.slug, reload)
  const { corto } = IDENTIDAD[oposicion.slug]
  const userId = session.status === 'signed-in' ? (session.user?.id ?? null) : null

  if (temarioState.status === 'unconfigured' || session.status === 'unconfigured') return <AvisoSinConexion />

  let cuerpo: React.ReactNode
  if (session.status === 'loading') {
    cuerpo = <Cargando />
  } else if (!userId) {
    const next = `/${oposicion.slug}/planificador/`
    cuerpo = (
      <Aviso
        titulo="Planifica tu estudio"
        className="py-10"
        acciones={
          <>
            <Link href={`/login/?next=${encodeURIComponent(next)}`} className={ACCION_PRINCIPAL}>
              Iniciar sesión
            </Link>
            <Link href={`/${oposicion.slug}/`} className={buttonVariants({ variant: 'outline' })}>
              Ver el temario
            </Link>
          </>
        }
      >
        <p>Inicia sesión para organizar en un calendario qué temas vas a estudiar cada día.</p>
      </Aviso>
    )
  } else if (temarioState.status === 'loading') {
    cuerpo = <Cargando />
  } else if (temarioState.status === 'error') {
    cuerpo = (
      <Aviso
        titulo="No se ha podido cargar el planificador"
        role="alert"
        className="py-10"
        acciones={
          <button type="button" className={ACCION_PRINCIPAL} onClick={() => setReload((n) => n + 1)}>
            Reintentar
          </button>
        }
      >
        <p>{temarioState.message}</p>
      </Aviso>
    )
  } else if (temarioState.status === 'missing') {
    cuerpo = <PlanificadorSinTemas />
  } else {
    cuerpo = (
      <Planificador
        key={`${temarioState.temario.oposicion.id}:${userId}`}
        oposicion={oposicion.slug}
        temario={temarioState.temario}
        userId={userId}
      />
    )
  }

  return (
    <div data-oposicion={oposicion.slug} className="flex min-h-[calc(100vh-4rem)] flex-col">
      <header className="banda-marina">
        <div className="container mx-auto max-w-7xl px-4 pt-6 pb-7 sm:pb-8">
          <p className="text-xs font-medium tracking-[0.18em] text-melocoton uppercase">{corto} · Calendario de estudio</p>
          <h1 className="titulo-fuego mt-2 text-[2rem] min-[25rem]:text-[2.5rem] sm:text-[3rem]">Planificador</h1>
          <p className="mt-3 max-w-2xl text-melocoton">
            Reparte los temas por días: los generales en azul y los específicos en rojo.
          </p>
        </div>
      </header>
      <div className="franja-peligro" aria-hidden="true" />

      <div className="container mx-auto w-full max-w-7xl flex-1 px-4 pb-12">{cuerpo}</div>

      <Pie izquierda={`${corto} · ${oposicion.organismo}`} derecha="Planificador" />
    </div>
  )
}

function Cargando() {
  return (
    <div className="mt-6 space-y-3" aria-busy="true">
      <span className="sr-only" role="status">
        Cargando el planificador…
      </span>
      <div className="h-10 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
      <div className="h-96 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
    </div>
  )
}
