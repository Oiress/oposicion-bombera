'use client'

import 'katex/dist/katex.min.css'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Aviso } from '@/components/aviso'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { useSession } from '@/lib/auth/session'
import { temaHref, type OposicionSlug } from '@/lib/oposiciones'
import { errorDetail } from '@/lib/supabase/errors'
import type { Temario } from '@/lib/temario'
import { cargarBanco, temasDeIds, type Banco } from '@/lib/tests/banco'
import { fetchIntento } from '@/lib/tests/intentos'
import { veredicto } from '@/lib/tests/nota'
import { prepararRepasoFallos } from '@/lib/tests/repaso'
import { hacerTestHref, testsHref, type PeticionTest } from '@/lib/tests/rutas'
import { tituloIntento } from '@/lib/tests/titulos'
import { type Letra, type PreguntaTest, type TestIntento } from '@/lib/tests/tipos'
import { useTemario } from '@/lib/use-temario'
import { ACCION_PRINCIPAL, ACCION_SECUNDARIA } from './estilos'
import { TestSkeleton } from './hacer-test-page'
import { ResultadoTest } from './resultado-test'

type Carga =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'missing' }
  | { status: 'ready'; intento: TestIntento; banco: Banco }

/** Revisión de un intento del historial: /<oposicion>/tests/resultado/?id=<id>. */
export function RevisionIntentoPage({ oposicion }: { oposicion: OposicionSlug }) {
  const searchParams = useSearchParams()
  const idParam = searchParams.get('id') ?? ''
  const id = /^\d{1,15}$/.test(idParam) ? Number(idParam) : null
  const session = useSession()
  const temarioState = useTemario(oposicion)
  const userId = session.status === 'signed-in' ? (session.user?.id ?? null) : null
  const temario = temarioState.status === 'ready' ? temarioState.temario : null

  const volver = (
    <Link href={testsHref(oposicion)} className={ACCION_SECUNDARIA}>
      Volver a Tests
    </Link>
  )

  if (id === null) {
    return (
      <Aviso titulo="Resultado no encontrado" acciones={volver}>
        <p>La dirección no corresponde a ningún intento.</p>
      </Aviso>
    )
  }
  if (temarioState.status === 'unconfigured' || session.status === 'unconfigured') return <AvisoSinConexion />
  if (temarioState.status === 'loading' || session.status === 'loading') return <TestSkeleton />
  if (!userId) {
    const next = `/${oposicion}/tests/resultado/?id=${id}`
    return (
      <Aviso
        titulo="Resultado del test"
        acciones={
          <>
            <Link href={`/login/?next=${encodeURIComponent(next)}`} className={ACCION_PRINCIPAL}>
              Iniciar sesión
            </Link>
            {volver}
          </>
        }
      >
        <p>Inicia sesión para ver tus resultados.</p>
      </Aviso>
    )
  }
  if (!temario) {
    return (
      <Aviso titulo="No se ha podido cargar el resultado" role="alert" acciones={volver}>
        <p>{temarioState.status === 'error' ? temarioState.message : 'El temario de esta oposición no está disponible.'}</p>
      </Aviso>
    )
  }
  return <Revision key={`${userId}|${id}`} userId={userId} oposicion={oposicion} temario={temario} id={id} volver={volver} />
}

function Revision({
  userId,
  oposicion,
  temario,
  id,
  volver,
}: {
  userId: string
  oposicion: OposicionSlug
  temario: Temario
  id: number
  volver: React.ReactNode
}) {
  const router = useRouter()
  const [carga, setCarga] = useState<Carga>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const intento = await fetchIntento(userId, id)
      if (!intento || intento.oposicion_id !== temario.oposicion.id) return null
      const banco = await cargarBanco(userId, temasDeIds(temario, intento.respuestas.map((r) => r.id)))
      return { intento, banco }
    })().then(
      (r) => {
        if (!cancelled) setCarga(r ? { status: 'ready', ...r } : { status: 'missing' })
      },
      (error: unknown) => {
        if (!cancelled) setCarga({ status: 'error', message: errorDetail(error) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [userId, id, temario])

  if (carga.status === 'loading') return <TestSkeleton />
  if (carga.status === 'error') {
    return (
      <Aviso titulo="No se ha podido cargar el resultado" role="alert" acciones={volver}>
        <p>{carga.message}</p>
      </Aviso>
    )
  }
  if (carga.status === 'missing') {
    return (
      <Aviso titulo="Resultado no encontrado" acciones={volver}>
        <p>Este intento no existe o no es tuyo.</p>
      </Aviso>
    )
  }

  const { intento, banco } = carga
  const tema = intento.tema_id != null ? (temario.temas.find((t) => t.id === intento.tema_id) ?? null) : null
  const bloque = intento.bloque_id ? (temario.bloques.find((b) => b.id === intento.bloque_id) ?? null) : null
  const titulo = tituloIntento(intento, temario, oposicion)

  const preguntas = intento.respuestas
    .map((r) => banco.preguntas.get(r.id))
    .filter((p): p is PreguntaTest => !!p)
  const respuestas: Record<string, Letra | null> = Object.fromEntries(intento.respuestas.map((r) => [r.id, r.elegida]))
  const perdidas = intento.respuestas.length - preguntas.length
  const fallos = preguntas.filter((p) => veredicto(p, respuestas[p.id]) !== 'acierto')

  const repetir: PeticionTest | null =
    intento.modo === 'tema' && tema
      ? { modo: 'tema', tema: tema.slug }
      : intento.modo === 'bloque' && bloque
        ? { modo: 'bloque', bloque: bloque.slug }
        : intento.modo === 'simulacro'
          ? { modo: 'simulacro' }
          : intento.modo === 'fallos'
            ? { modo: 'fallos' }
            : null

  const fecha = new Date(intento.created_at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })

  return (
    <ResultadoTest
      oposicion={oposicion}
      titulo={titulo}
      modo={intento.modo}
      recuento={intento}
      duracionS={intento.duracion_s}
      fecha={fecha}
      preguntas={preguntas}
      respuestas={respuestas}
      temaDe={banco.temaDe}
      nota={
        perdidas > 0
          ? `${perdidas} ${perdidas === 1 ? 'pregunta ya no está' : 'preguntas ya no están'} en el banco (el test del tema se ha actualizado) y no ${perdidas === 1 ? 'sale' : 'salen'} en la revisión; la nota es la que se guardó.`
          : null
      }
      acciones={
        <>
          {repetir && (
            <Link href={hacerTestHref(oposicion, repetir)} className={ACCION_PRINCIPAL}>
              Repetir
            </Link>
          )}
          {fallos.length > 0 && (
            <button
              type="button"
              className={ACCION_SECUNDARIA}
              onClick={() => {
                const { href } = prepararRepasoFallos({
                  userId,
                  oposicion,
                  temario,
                  temaSlug: tema?.slug ?? null,
                  bloqueSlug: bloque?.slug ?? null,
                  ids: fallos.map((p) => p.id),
                })
                router.push(href)
              }}
            >
              Repasar los fallos ({fallos.length})
            </button>
          )}
          {tema && (
            <Link href={temaHref(oposicion, tema.slug)} className={ACCION_SECUNDARIA}>
              Ir al tema
            </Link>
          )}
        </>
      }
    />
  )
}
