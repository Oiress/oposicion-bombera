'use client'

import 'katex/dist/katex.min.css'

import { useEffect, useEffectEvent, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { toast } from 'sonner'
import { Aviso } from '@/components/aviso'
import { AvisoSinConexion } from '@/components/aviso-sin-conexion'
import { IDENTIDAD } from '@/components/oposiciones/identidad'
import { hasTemaAccess } from '@/lib/access'
import { useSession, type RoleState } from '@/lib/auth/session'
import { temaHref, type OposicionSlug } from '@/lib/oposiciones'
import { temaSlugSchema } from '@/lib/schemas'
import { errorDetail, toDataError } from '@/lib/supabase/errors'
import { temaConTest, type BloqueConTemas, type TemaResumen, type Temario } from '@/lib/temario'
import { cargarBanco, temasConTestLegibles, temasDeIds, type Banco } from '@/lib/tests/banco'
import {
  borrarEnCurso,
  claveTest,
  desmarcarActivo,
  esActivo,
  guardarEnCurso,
  leerEnCurso,
  marcarActivo,
  type TestEnCurso,
} from '@/lib/tests/en-curso'
import { fetchUltimasRespuestas, guardarIntento } from '@/lib/tests/intentos'
import { formatoReloj, recontar, veredicto } from '@/lib/tests/nota'
import { prepararRepasoFallos } from '@/lib/tests/repaso'
import { testsHref } from '@/lib/tests/rutas'
import {
  BLOQUE_CANTIDADES,
  cantidadBloque,
  seleccionarBloque,
  seleccionarFallos,
  seleccionarSimulacro,
  seleccionarTema,
  SIMULACROS,
  type ConfigSimulacro,
} from '@/lib/tests/seleccion'
import { esModo, INTENTO_LIMITES, MODO_LABEL, type Correccion, type Letra, type ModoTest, type PreguntaTest } from '@/lib/tests/tipos'
import { useTemario } from '@/lib/use-temario'
import { ACCION_PRINCIPAL, ACCION_SECUNDARIA } from './estilos'
import { ResultadoTest, type EstadoGuardado } from './resultado-test'
import { Segmentado } from './segmentado'
import { TestEnCursoView, type MotivoFin } from './test-en-curso'

// ── Qué test se pide ──────────────────────────────────────────────────────────

interface Objetivo {
  modo: ModoTest
  clave: string
  titulo: string
  temaSlug: string | null
  bloqueSlug: string | null
  tema: TemaResumen | null
  bloque: BloqueConTemas | null
  /** Temas con test que intervienen (y que el usuario puede leer). */
  temas: TemaResumen[]
  config: ConfigSimulacro | null
}

type Resolucion = { objetivo: Objetivo } | { aviso: { titulo: string; texto: string } }

function resolverObjetivo(
  temario: Temario,
  oposicion: OposicionSlug,
  modo: ModoTest,
  t: string | null,
  b: string | null,
  role: RoleState,
): Resolucion {
  const rol = role === 'premium' || role === 'free' ? role : null
  const bloqueDe = (tema: TemaResumen) => temario.bloques.find((x) => x.id === tema.bloque_id) ?? null

  if (modo === 'tema') {
    const tema = temario.temas.find((x) => x.slug === t)
    if (!tema) return { aviso: { titulo: 'Test no encontrado', texto: 'Este tema no existe en el temario.' } }
    if (!temaConTest(tema)) {
      return { aviso: { titulo: tema.titulo, texto: 'Este tema aún no tiene test. Aparecerá aquí en cuanto esté listo.' } }
    }
    if (rol && !hasTemaAccess(rol, tema)) {
      return { aviso: { titulo: tema.titulo, texto: 'Tu cuenta no tiene permiso para hacer el test de este tema.' } }
    }
    return {
      objetivo: {
        modo,
        clave: claveTest(modo, tema.slug, null),
        titulo: `Tema ${tema.numero} · ${tema.titulo}`,
        temaSlug: tema.slug,
        bloqueSlug: bloqueDe(tema)?.slug ?? null,
        tema,
        bloque: bloqueDe(tema),
        temas: [tema],
        config: null,
      },
    }
  }

  if (modo === 'bloque') {
    const bloque = temario.bloques.find((x) => x.slug === b)
    if (!bloque) return { aviso: { titulo: 'Test no encontrado', texto: 'Este bloque no existe en el temario.' } }
    const temas = temasConTestLegibles(bloque.temas, role)
    if (temas.length === 0) {
      return { aviso: { titulo: bloque.titulo, texto: 'Este bloque aún no tiene temas con test que puedas hacer.' } }
    }
    return {
      objetivo: {
        modo,
        clave: claveTest(modo, null, bloque.slug),
        titulo: `Test de bloque · ${bloque.titulo}`,
        temaSlug: null,
        bloqueSlug: bloque.slug,
        tema: null,
        bloque,
        temas,
        config: null,
      },
    }
  }

  if (modo === 'simulacro') {
    const config = SIMULACROS[oposicion] ?? null
    if (!config) return { aviso: { titulo: 'Simulacro', texto: 'El simulacro de esta oposición estará disponible próximamente.' } }
    const bloques = new Set(config.partes.flatMap((p) => p.bloques))
    const temas = temasConTestLegibles(
      temario.bloques.filter((x) => bloques.has(x.slug)).flatMap((x) => x.temas),
      role,
    )
    if (temas.length === 0) {
      return { aviso: { titulo: config.titulo, texto: 'Todavía no hay preguntas para el simulacro.' } }
    }
    return {
      objetivo: {
        modo,
        clave: claveTest(modo, null, null),
        titulo: config.titulo,
        temaSlug: null,
        bloqueSlug: null,
        tema: null,
        bloque: null,
        temas,
        config,
      },
    }
  }

  // Fallos, de todo o filtrados por tema o por bloque.
  const tema = t ? (temario.temas.find((x) => x.slug === t) ?? null) : null
  const bloque = !tema && b ? (temario.bloques.find((x) => x.slug === b) ?? null) : null
  if ((t && !tema) || (b && !t && !bloque)) {
    return { aviso: { titulo: 'Test no encontrado', texto: 'La dirección no corresponde a ningún tema ni bloque.' } }
  }
  const base = tema ? [tema] : bloque ? bloque.temas : temario.temas
  return {
    objetivo: {
      modo,
      clave: claveTest(modo, tema?.slug ?? null, bloque?.slug ?? null),
      titulo: tema ? `Repaso de fallos · ${tema.titulo}` : bloque ? `Repaso de fallos · ${bloque.titulo}` : 'Repaso de fallos',
      temaSlug: tema?.slug ?? null,
      bloqueSlug: bloque?.slug ?? null,
      tema,
      bloque,
      temas: temasConTestLegibles(base, role),
      config: null,
    },
  }
}

function slugValido(value: string | null): boolean {
  return value === null || temaSlugSchema.safeParse(value).success
}

// ── Página ────────────────────────────────────────────────────────────────────

/**
 * /<oposicion>/tests/hacer/?modo=tema&t=<slug> · ?modo=bloque&b=<bloque>&n=20 ·
 * ?modo=simulacro · ?modo=fallos (opcional &t= o &b=).
 */
export function HacerTestPage({ oposicion }: { oposicion: OposicionSlug }) {
  const searchParams = useSearchParams()
  const session = useSession()
  const [reload, setReload] = useState(0)
  const [ronda, setRonda] = useState(0)
  const temarioState = useTemario(oposicion, reload)

  const modo = searchParams.get('modo')
  const t = searchParams.get('t')
  const b = searchParams.get('b')
  const aqui = `/${oposicion}/tests/hacer/?${searchParams.toString()}`

  const volver = (
    <Link href={testsHref(oposicion)} className={ACCION_SECUNDARIA}>
      Volver a Tests
    </Link>
  )

  if (!esModo(modo) || !slugValido(t) || !slugValido(b)) {
    return (
      <Aviso titulo="Test no encontrado" acciones={volver}>
        <p>La dirección no corresponde a ningún test.</p>
      </Aviso>
    )
  }
  if (temarioState.status === 'unconfigured' || session.status === 'unconfigured') return <AvisoSinConexion />
  if (temarioState.status === 'loading' || session.status === 'loading') return <TestSkeleton />
  if (temarioState.status === 'error') {
    return (
      <Aviso
        titulo="No se ha podido cargar el test"
        role="alert"
        acciones={
          <>
            <button type="button" className={ACCION_PRINCIPAL} onClick={() => setReload((n) => n + 1)}>
              Reintentar
            </button>
            {volver}
          </>
        }
      >
        <p>{temarioState.message}</p>
      </Aviso>
    )
  }
  if (session.status !== 'signed-in' || !session.user) {
    return (
      <Aviso
        titulo={MODO_LABEL[modo]}
        acciones={
          <>
            <Link href={`/login/?next=${encodeURIComponent(aqui)}`} className={ACCION_PRINCIPAL}>
              Iniciar sesión
            </Link>
            {volver}
          </>
        }
      >
        <p>Inicia sesión para hacer los tests y guardar tus notas.</p>
      </Aviso>
    )
  }
  if (temarioState.status === 'missing' || temarioState.temario.temas.length === 0) {
    return (
      <Aviso titulo="Tests: próximamente" acciones={volver}>
        <p>Los tests de esta oposición aparecerán en cuanto estén listos sus temas.</p>
      </Aviso>
    )
  }
  // Con el rol se sabe qué temas se pueden leer.
  if (session.role === null) return <TestSkeleton />

  const temario = temarioState.temario
  const resolucion = resolverObjetivo(temario, oposicion, modo, t, b, session.role)
  if ('aviso' in resolucion) {
    return (
      <Aviso titulo={resolucion.aviso.titulo} acciones={volver}>
        <p>{resolucion.aviso.texto}</p>
      </Aviso>
    )
  }
  const { objetivo } = resolucion

  return (
    <SesionTest
      key={`${session.user.id}|${objetivo.clave}|${ronda}`}
      userId={session.user.id}
      oposicion={oposicion}
      temario={temario}
      objetivo={objetivo}
      role={session.role}
      aqui={aqui}
      inicial={{
        correccion: searchParams.get('correccion') === 'final' ? 'final' : 'momento',
        enOrden: searchParams.get('orden') === 'tema',
        n: cantidadBloque(searchParams.get('n')),
      }}
      onReiniciar={() => setRonda((n) => n + 1)}
    />
  )
}

export function TestSkeleton() {
  return (
    <div className="container mx-auto max-w-4xl px-4 py-10" aria-busy="true">
      <span className="sr-only" role="status">
        Cargando el test…
      </span>
      <div className="h-8 w-2/3 animate-pulse rounded bg-muted" aria-hidden="true" />
      <div className="mt-6 h-64 animate-pulse rounded-xl bg-muted" aria-hidden="true" />
    </div>
  )
}

// ── Sesión de test: intro → en curso → resultado ──────────────────────────────

type Vista =
  | { v: 'cargando' }
  | { v: 'error'; message: string }
  | { v: 'intro' }
  | { v: 'pendiente'; estado: TestEnCurso }
  | { v: 'en-curso'; estado: TestEnCurso }
  | { v: 'resultado'; estado: TestEnCurso; guardado: EstadoGuardado }

interface Datos {
  banco: Banco
  /** Última respuesta de cada pregunta (solo en el repaso de fallos). */
  ultimas: Map<string, Letra | null> | null
  /** Preguntas de un test a medias que ya no están en el almacén. */
  perdidas: number
}

interface SesionProps {
  userId: string
  oposicion: OposicionSlug
  temario: Temario
  objetivo: Objetivo
  role: RoleState
  aqui: string
  inicial: { correccion: Correccion; enOrden: boolean; n: number }
  onReiniciar: () => void
}

function preguntasDe(estado: TestEnCurso, banco: Banco): PreguntaTest[] {
  return estado.ids.map((id) => banco.preguntas.get(id)).filter((p): p is PreguntaTest => !!p)
}

function duracion(estado: TestEnCurso): number {
  const fin = estado.terminado ?? Date.now()
  const hasta = estado.limite ? Math.min(fin, estado.limite) : fin
  return Math.max(0, Math.round((hasta - estado.inicio) / 1000))
}

function SesionTest({ userId, oposicion, temario, objetivo, role, aqui, inicial, onReiniciar }: SesionProps) {
  const router = useRouter()
  const [vista, setVista] = useState<Vista>({ v: 'cargando' })
  const [datos, setDatos] = useState<Datos | null>(null)
  const [correccion, setCorreccion] = useState<Correccion>(inicial.correccion)
  const [enOrden, setEnOrden] = useState(inicial.enOrden)
  const [cantidad, setCantidad] = useState(inicial.n)

  function guardar(estado: TestEnCurso, banco: Banco) {
    const preguntas = preguntasDe(estado, banco)
    const recuento = recontar(preguntas, estado.respuestas)
    guardarIntento({
      oposicionId: temario.oposicion.id,
      modo: estado.modo,
      temaId: estado.modo === 'tema' ? (objetivo.tema?.id ?? null) : null,
      bloqueId: estado.modo === 'bloque' ? (objetivo.bloque?.id ?? null) : null,
      recuento,
      duracionS: duracion(estado),
      respuestas: preguntas.map((p) => ({ id: p.id, elegida: estado.respuestas[p.id] ?? null })),
    }).then(
      () => {
        borrarEnCurso(userId, oposicion, estado.clave)
        setVista((v) => (v.v === 'resultado' ? { ...v, guardado: { status: 'guardado' } } : v))
      },
      (error: unknown) => {
        const e = toDataError(error)
        if (e.kind === 'session') {
          // El resultado queda en el navegador y se guarda al volver.
          toast.error('Tu sesión ha caducado', { description: 'Vuelve a entrar y se guardará el resultado.' })
          router.push(`/login/?next=${encodeURIComponent(aqui)}`)
          return
        }
        setVista((v) => (v.v === 'resultado' ? { ...v, guardado: { status: 'error', message: e.message } } : v))
      },
    )
  }

  const cargar = useEffectEvent(async (): Promise<{ datos: Datos; previo: TestEnCurso | null }> => {
    const previo = leerEnCurso(userId, oposicion, objetivo.clave)
    let temas = objetivo.temas
    let ultimas: Map<string, Letra | null> | null = null
    if (objetivo.modo === 'fallos') {
      ultimas = await fetchUltimasRespuestas(userId, temario.oposicion.id)
      const conRespuestas = new Set(temasDeIds(temario, ultimas.keys()).map((x) => x.id))
      temas = temas.filter((x) => conRespuestas.has(x.id))
    }
    if (previo) temas = [...temas, ...temasConTestLegibles(temasDeIds(temario, previo.ids), role)]
    const banco = await cargarBanco(userId, temas)
    if (!previo) return { datos: { banco, ultimas, perdidas: 0 }, previo: null }
    const ids = previo.ids.filter((id) => banco.preguntas.has(id))
    return {
      datos: { banco, ultimas, perdidas: previo.ids.length - ids.length },
      previo: ids.length ? { ...previo, ids, actual: Math.min(previo.actual, ids.length - 1) } : null,
    }
  })

  const alCargar = useEffectEvent((datos: Datos, previo: TestEnCurso | null) => {
    setDatos(datos)
    if (!previo) {
      borrarEnCurso(userId, oposicion, objetivo.clave)
      setVista({ v: 'intro' })
    } else if (previo.terminado) {
      setVista({ v: 'resultado', estado: previo, guardado: { status: 'guardando' } })
      guardar(previo, datos.banco)
    } else if (esActivo(userId, oposicion, objetivo.clave)) {
      setVista({ v: 'en-curso', estado: previo })
    } else {
      setVista({ v: 'pendiente', estado: previo })
    }
  })

  useEffect(() => {
    let cancelled = false
    cargar().then(
      ({ datos, previo }) => {
        if (!cancelled) alCargar(datos, previo)
      },
      (error: unknown) => {
        if (!cancelled) setVista({ v: 'error', message: errorDetail(error) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  const volver = (
    <Link href={testsHref(oposicion)} className={ACCION_SECUNDARIA}>
      Volver a Tests
    </Link>
  )

  if (vista.v === 'cargando' || !datos) {
    if (vista.v === 'error') {
      return (
        <Aviso
          titulo="No se ha podido preparar el test"
          role="alert"
          acciones={
            <>
              <button type="button" className={ACCION_PRINCIPAL} onClick={onReiniciar}>
                Reintentar
              </button>
              {volver}
            </>
          }
        >
          <p>{vista.message}</p>
        </Aviso>
      )
    }
    return <TestSkeleton />
  }

  const { banco } = datos

  // ── Selección al empezar ─────────────────────────────────────────────────
  function seleccionar(): PreguntaTest[] {
    if (objetivo.modo === 'tema') {
      const test = banco.tests[0]?.test
      return test ? seleccionarTema(test, enOrden) : []
    }
    if (objetivo.modo === 'bloque') return seleccionarBloque(banco.tests.map((x) => x.test), cantidad)
    if (objetivo.modo === 'simulacro' && objetivo.config) {
      const bloqueDeTest = new Map(banco.tests.map((x) => [x.test, temario.bloques.find((bl) => bl.id === x.tema.bloque_id)?.slug ?? '']))
      return seleccionarSimulacro(objetivo.config, banco.tests.map((x) => x.test), (test) => bloqueDeTest.get(test) ?? '')
    }
    return seleccionarFallos(
      banco.tests.map((x) => x.test),
      datos?.ultimas ?? new Map(),
    )
  }

  function empezar() {
    const preguntas = seleccionar().slice(0, INTENTO_LIMITES.maxPreguntas)
    if (preguntas.length === 0) {
      toast.error('No hay preguntas para este test.')
      return
    }
    const ahora = Date.now()
    const estado: TestEnCurso = {
      v: 1,
      userId,
      oposicion,
      clave: objetivo.clave,
      modo: objetivo.modo,
      temaSlug: objetivo.temaSlug,
      bloqueSlug: objetivo.bloqueSlug,
      titulo: objetivo.titulo,
      ids: preguntas.map((p) => p.id),
      respuestas: {},
      marcadas: [],
      actual: 0,
      correccion: objetivo.modo === 'simulacro' ? 'final' : correccion,
      inicio: ahora,
      limite: objetivo.config ? ahora + objetivo.config.minutos * 60_000 : null,
      terminado: null,
    }
    guardarEnCurso(estado)
    marcarActivo(userId, oposicion, estado.clave)
    setVista({ v: 'en-curso', estado })
    window.scrollTo({ top: 0 })
  }

  function cambio(estado: TestEnCurso) {
    guardarEnCurso(estado)
    setVista({ v: 'en-curso', estado })
  }

  function terminar(estado: TestEnCurso, motivo: MotivoFin) {
    const fin: TestEnCurso = { ...estado, terminado: Date.now() }
    guardarEnCurso(fin)
    desmarcarActivo(userId, oposicion, fin.clave)
    setVista({ v: 'resultado', estado: fin, guardado: { status: 'guardando' } })
    if (motivo === 'tiempo') toast('Se ha acabado el tiempo', { description: 'El simulacro se ha corregido solo.' })
    window.scrollTo({ top: 0 })
    guardar(fin, banco)
  }

  function descartar(estado: TestEnCurso) {
    borrarEnCurso(userId, oposicion, estado.clave)
    desmarcarActivo(userId, oposicion, estado.clave)
    setVista({ v: 'intro' })
  }

  /** Empieza un repaso con las preguntas falladas o en blanco de este intento. */
  function repasarFallos(estado: TestEnCurso, fallos: PreguntaTest[]) {
    const { href, clave } = prepararRepasoFallos({
      userId,
      oposicion,
      temario,
      temaSlug: estado.modo === 'tema' || estado.modo === 'fallos' ? estado.temaSlug : null,
      bloqueSlug: estado.modo === 'bloque' || estado.modo === 'fallos' ? estado.bloqueSlug : null,
      ids: fallos.map((p) => p.id),
    })
    // Mismo test (repaso de un repaso): se vuelve a montar; si no, se navega
    // y el cambio de clave lo monta de nuevo.
    if (clave === objetivo.clave) {
      router.replace(href)
      onReiniciar()
    } else {
      router.push(href)
    }
    window.scrollTo({ top: 0 })
  }

  // ── Vistas ─────────────────────────────────────────────────────────────
  if (vista.v === 'en-curso') {
    const preguntas = preguntasDe(vista.estado, banco)
    return (
      <TestEnCursoView
        estado={vista.estado}
        preguntas={preguntas}
        temaDe={banco.temaDe}
        conTema={objetivo.modo !== 'tema'}
        onCambio={cambio}
        onTerminar={(motivo) => terminar(vista.estado, motivo)}
      />
    )
  }

  if (vista.v === 'resultado') {
    const { estado } = vista
    const preguntas = preguntasDe(estado, banco)
    const recuento = recontar(preguntas, estado.respuestas)
    const fallos = preguntas.filter((p) => veredicto(p, estado.respuestas[p.id]) !== 'acierto')
    const tema = objetivo.tema
    return (
      <ResultadoTest
        oposicion={oposicion}
        titulo={estado.titulo}
        modo={estado.modo}
        recuento={recuento}
        duracionS={duracion(estado)}
        preguntas={preguntas}
        respuestas={estado.respuestas}
        temaDe={banco.temaDe}
        guardado={vista.guardado}
        onReintentarGuardar={() => {
          setVista({ ...vista, guardado: { status: 'guardando' } })
          guardar(estado, banco)
        }}
        nota={datos.perdidas > 0 ? `${datos.perdidas} preguntas de este test ya no están en el banco y no cuentan.` : null}
        acciones={
          <>
            <button type="button" className={ACCION_PRINCIPAL} onClick={onReiniciar}>
              Repetir
            </button>
            {fallos.length > 0 && (
              <button type="button" className={ACCION_SECUNDARIA} onClick={() => repasarFallos(estado, fallos)}>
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

  // Intro o «a medias»
  const pendiente = vista.v === 'pendiente' ? vista.estado : null
  return (
    <div data-oposicion={oposicion} className="flex min-h-[calc(100vh-4rem)] flex-col">
      <header className="banda-marina">
        <div className="container mx-auto max-w-3xl px-4 pt-4 pb-7 sm:pt-5">
          <Link
            href={testsHref(oposicion)}
            className="inline-flex items-center gap-1.5 rounded text-sm text-white/85 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-ambar/70"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Volver a Tests
          </Link>
          <p className="mt-4 text-xs font-medium tracking-[0.18em] text-melocoton uppercase">
            {IDENTIDAD[oposicion].corto} · {MODO_LABEL[objetivo.modo]}
          </p>
          <h1 className="mt-2 font-heading text-[1.625rem] leading-[1.15] font-extrabold text-white sm:text-[2rem]">
            {objetivo.titulo}
          </h1>
        </div>
      </header>
      <div className="franja-peligro" aria-hidden="true" />

      <div className="container mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        {vista.v === 'error' ? (
          <p role="alert" className="text-[var(--ojo-fg)]">
            {vista.message}
          </p>
        ) : pendiente ? (
          <Pendiente estado={pendiente} total={preguntasDe(pendiente, banco).length} onContinuar={() => {
            marcarActivo(userId, oposicion, pendiente.clave)
            setVista({ v: 'en-curso', estado: pendiente })
          }} onDescartar={() => descartar(pendiente)} />
        ) : (
          <Intro
            objetivo={objetivo}
            datos={datos}
            temario={temario}
            oposicion={oposicion}
            correccion={correccion}
            setCorreccion={setCorreccion}
            enOrden={enOrden}
            setEnOrden={setEnOrden}
            cantidad={cantidad}
            setCantidad={setCantidad}
            onEmpezar={empezar}
          />
        )}
      </div>
    </div>
  )
}

function Pendiente({
  estado,
  total,
  onContinuar,
  onDescartar,
}: {
  estado: TestEnCurso
  total: number
  onContinuar: () => void
  onDescartar: () => void
}) {
  const respondidas = estado.ids.filter((id) => estado.respuestas[id]).length
  const fecha = new Date(estado.inicio).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
  // Se calcula al pintar: es un aviso, no un reloj.
  const [ahora] = useState(() => Date.now())
  const restante = estado.limite ? Math.max(0, (estado.limite - ahora) / 1000) : null
  return (
    <section aria-labelledby="titulo-pendiente" className="rounded-xl border-2 border-ambar bg-card p-5">
      <h2 id="titulo-pendiente" className="font-heading text-xl font-extrabold text-titulo">
        Tienes este test a medias
      </h2>
      <p className="mt-2 text-muted-foreground">
        Lo empezaste el {fecha}. Llevas {respondidas} de {total} respondidas.
        {restante !== null &&
          (restante > 0
            ? ` Te quedan ${formatoReloj(restante)} de tiempo.`
            : ' Se ha acabado el tiempo: al continuar se corregirá.')}
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" className={ACCION_PRINCIPAL} onClick={onContinuar} autoFocus>
          Continuar
        </button>
        <button type="button" className={ACCION_SECUNDARIA} onClick={onDescartar}>
          Descartarlo y empezar otro
        </button>
      </div>
    </section>
  )
}

function Intro({
  objetivo,
  datos,
  temario,
  correccion,
  setCorreccion,
  enOrden,
  setEnOrden,
  cantidad,
  setCantidad,
  onEmpezar,
  oposicion,
}: {
  objetivo: Objetivo
  datos: Datos
  temario: Temario
  oposicion: OposicionSlug
  correccion: Correccion
  setCorreccion: (c: Correccion) => void
  enOrden: boolean
  setEnOrden: (v: boolean) => void
  cantidad: number
  setCantidad: (n: number) => void
  onEmpezar: () => void
}) {
  const { banco } = datos
  const disponibles = banco.tests.reduce((s, x) => s + x.test.preguntas.length, 0)
  const fallos =
    objetivo.modo === 'fallos'
      ? banco.tests
          .flatMap((x) => x.test.preguntas)
          .filter((p) => datos.ultimas?.has(p.id) && datos.ultimas.get(p.id) !== p.respuesta).length
      : 0

  let total = disponibles
  if (objetivo.modo === 'bloque') total = cantidad > 0 ? Math.min(cantidad, disponibles) : disponibles
  if (objetivo.modo === 'simulacro' && objetivo.config) {
    total = partesSimulacro(objetivo.config, banco, temario).reduce((s, p) => s + Math.min(p.parte.preguntas, p.hay), 0)
  }
  if (objetivo.modo === 'fallos') total = fallos
  total = Math.min(total, INTENTO_LIMITES.maxPreguntas)

  const sinPreguntas = disponibles === 0 || total === 0

  return (
    <div className="space-y-6">
      {objetivo.modo === 'simulacro' && objetivo.config && (
        <SimulacroInfo config={objetivo.config} banco={banco} temario={temario} />
      )}

      {objetivo.modo === 'fallos' && sinPreguntas ? (
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="font-heading text-lg font-extrabold text-titulo">No tienes fallos pendientes</p>
          <p className="mt-2 text-muted-foreground">
            Aquí salen las preguntas que fallaste o dejaste en blanco la última vez que las respondiste. Haz algún test y
            vuelve.
          </p>
          <Link href={testsHref(oposicion)} className={`${ACCION_PRINCIPAL} mt-4`}>
            Ir a Tests
          </Link>
        </div>
      ) : sinPreguntas ? (
        <p className="text-muted-foreground" role="status">
          No se ha podido cargar ninguna pregunta de este test.
        </p>
      ) : (
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="font-heading text-lg font-extrabold text-titulo">
            {total} {total === 1 ? 'pregunta' : 'preguntas'}
            {objetivo.modo === 'simulacro' && objetivo.config && ` · ${objetivo.config.minutos} minutos`}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.9375rem] text-muted-foreground marker:text-fuego">
            <li>Cuatro opciones; solo una es correcta. Puedes dejarla en blanco.</li>
            <li>Netas = aciertos − errores / 3: cada error resta un tercio; las blancas no restan.</li>
            <li>Nota sobre 10 = netas / preguntas × 10.</li>
            {objetivo.modo === 'simulacro' && (
              <li>Corrección al final. Al llegar a cero el reloj, se corrige solo. Para aprobar hace falta un 5.</li>
            )}
            {objetivo.modo === 'fallos' && (
              <li>Son las preguntas que fallaste o dejaste en blanco la última vez que las respondiste.</li>
            )}
          </ul>

          <div className="mt-5 space-y-4">
            {objetivo.modo === 'bloque' && (
              <Opcion etiqueta="Cuántas preguntas">
                <Segmentado
                  etiqueta="Cuántas preguntas"
                  valor={String(cantidad)}
                  onCambio={(v) => setCantidad(Number(v))}
                  opciones={BLOQUE_CANTIDADES.map((n) => ({ valor: String(n), etiqueta: n === 0 ? `Todas (${disponibles})` : String(n) }))}
                />
              </Opcion>
            )}
            {objetivo.modo !== 'simulacro' && (
              <Opcion etiqueta="Corrección">
                <Segmentado
                  etiqueta="Corrección"
                  valor={correccion}
                  onCambio={setCorreccion}
                  opciones={[
                    { valor: 'momento', etiqueta: 'Al momento' },
                    { valor: 'final', etiqueta: 'Al final' },
                  ]}
                />
              </Opcion>
            )}
            {objetivo.modo === 'tema' && (
              <Opcion etiqueta="Orden de las preguntas">
                <Segmentado
                  etiqueta="Orden de las preguntas"
                  valor={enOrden ? 'tema' : 'azar'}
                  onCambio={(v) => setEnOrden(v === 'tema')}
                  opciones={[
                    { valor: 'azar', etiqueta: 'Al azar' },
                    { valor: 'tema', etiqueta: 'En orden' },
                  ]}
                />
              </Opcion>
            )}
          </div>

          <button type="button" className={`${ACCION_PRINCIPAL} mt-6 h-11 px-6 text-base`} onClick={onEmpezar}>
            {objetivo.modo === 'simulacro' ? 'Empezar el simulacro' : 'Empezar'}
          </button>
          <p className="mt-3 text-xs text-muted-foreground">
            Las opciones salen siempre en su orden (a, b, c, d). Si recargas la página, el test sigue donde estaba.
          </p>
        </div>
      )}

      {banco.fallidos.length > 0 && (
        <p className="text-sm text-muted-foreground" role="note">
          {banco.fallidos.length === 1
            ? 'No se ha podido cargar el test de 1 tema; sus preguntas no entran.'
            : `No se han podido cargar los tests de ${banco.fallidos.length} temas; sus preguntas no entran.`}
        </p>
      )}
    </div>
  )
}

function Opcion({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="w-48 max-w-full font-heading text-sm font-bold text-foreground">{etiqueta}</span>
      {children}
    </div>
  )
}

/** Preguntas disponibles para cada parte del simulacro. */
function partesSimulacro(config: ConfigSimulacro, banco: Banco, temario: Temario) {
  const slugDe = new Map(temario.bloques.map((b) => [b.id, b.slug]))
  return config.partes.map((parte) => ({
    parte,
    hay: banco.tests
      .filter((x) => parte.bloques.includes(slugDe.get(x.tema.bloque_id ?? '') ?? ''))
      .reduce((s, x) => s + x.test.preguntas.length, 0),
  }))
}

function SimulacroInfo({ config, banco, temario }: { config: ConfigSimulacro; banco: Banco; temario: Temario }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <p className="text-[0.9375rem]">{config.descripcion}</p>
      <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
        {partesSimulacro(config, banco, temario).map(({ parte, hay }) => {
          return (
            <li key={parte.etiqueta}>
              <strong className="text-foreground">{parte.etiqueta}:</strong> {Math.min(parte.preguntas, hay)} preguntas al azar
              entre {hay} disponibles
              {hay < parte.preguntas && ` (faltan ${parte.preguntas - hay} para las ${parte.preguntas} del examen)`}.
            </li>
          )
        })}
      </ul>
    </div>
  )
}
