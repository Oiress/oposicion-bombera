'use client'

import {
  Children,
  Fragment,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import {
  BookOpen,
  Check,
  Clock,
  Flame,
  Mic,
  Quote,
  RotateCcw,
  Scale,
  Siren,
  Timer,
  TriangleAlert,
  X,
} from 'lucide-react'
import { esClaveTruco } from '@/lib/personalizacion/tipos'
import { ANNOTATION_UI_ATTR } from './highlight-renderer'
import { atributoMargen, enDosColumnas, etiquetaDe, lineasCabecera, lineasEnMargen } from './margen'
import { TrucoEditable } from './truco-editable'

/*
 * Componentes propios de los temas (guía de estilo de los temas). Reglas:
 *
 * - Las props llegan como texto (next-mdx-remote 6 bloquea las expresiones
 *   {…}); un atributo sin valor (`literal`) llega como true.
 * - Los hijos son Markdown ya convertido: sus párrafos y elementos de lista
 *   traen el data-pid que usan subrayados, notas y progreso. Aquí solo se
 *   envuelven, nunca se rehacen ni se les quita ni añade texto: los
 *   subrayados guardan posiciones de carácter dentro de cada bloque.
 * - Lo que se añade dentro de un bloque anotable (el estado de una opción de
 *   Pregunta) va en un componente sin `children` y con data-annotation-ui,
 *   para que no cuente en esas posiciones.
 * - Estilos en globals.css (clases t-*). Los recuadros cortos llevan
 *   `data-margen` y las listas de elementos cortos `data-columnas`: en modo
 *   amplio, con sitio, van al margen o en dos columnas (margen.ts, visor.css).
 */

type Prop = unknown

interface ConHijos {
  children?: ReactNode
}

/** Valor de una prop de texto ('' o ausente → undefined). */
function texto(value: Prop): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined
  if (typeof value === 'number') return String(value)
  return undefined
}

/** Atributo booleano escrito sin valor (`literal`) o como texto. */
function activo(value: Prop): boolean {
  if (value === true) return true
  if (typeof value === 'string') return value.trim().toLowerCase() !== 'false'
  return false
}

const ICONO = { 'aria-hidden': true, focusable: false } as const

// ── De bloque ─────────────────────────────────────────────────────────────────

/** Epígrafe literal de las bases, en tarjetas numeradas. */
export function Epigrafes({ fuente, children }: ConHijos & { fuente?: Prop }) {
  const f = texto(fuente)
  return (
    <section className="t-epigrafes" aria-label="Epígrafes del tema">
      <div className="t-cab">
        <span className="t-chip">Epígrafes del tema</span>
      </div>
      {children}
      {f && <p className="t-epigrafes-fuente">{f}</p>}
    </section>
  )
}

/** Normas que se estudian. */
export function Normativa({ children }: ConHijos) {
  return (
    <div
      className="t-caja t-normativa"
      role="note"
      aria-label="Normativa"
      data-margen={atributoMargen(lineasCabecera() + lineasEnMargen(children))}
    >
      <div className="t-cab">
        <Scale {...ICONO} />
        Normativa
      </div>
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

/** Artículo citado o parafraseado; con `literal`, texto exacto del BOE. */
export function Articulo({
  n,
  ley,
  titulo,
  literal,
  children,
}: ConHijos & { n?: Prop; ley?: Prop; titulo?: Prop; literal?: Prop }) {
  const numero = texto(n)
  const norma = texto(ley)
  const sumilla = texto(titulo)
  const esLiteral = activo(literal)
  const chip = [numero && `Art. ${numero}`, norma].filter(Boolean).join(' ')
  return (
    <div className="t-articulo" data-literal={esLiteral ? '' : undefined}>
      <div className="t-cab">
        {chip && <span className="t-articulo-chip">{chip}</span>}
        {sumilla && <span className="t-articulo-sumilla">{sumilla}</span>}
        {esLiteral && (
          <span className="t-chip t-articulo-literal">
            <Quote {...ICONO} />
            Texto literal
          </span>
        )}
      </div>
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

/**
 * Mnemotecnia o asociación. El emoji hace de ancla visual. Con `clave` (la
 * pone la compilación del tema) la usuaria puede tener su propia versión: ver
 * truco-editable.tsx.
 */
export function Truco({ titulo, emoji, clave, children }: ConHijos & { titulo?: Prop; emoji?: Prop; clave?: Prop }) {
  const k = texto(clave)
  const t = texto(titulo)
  return (
    <TrucoEditable
      titulo={t}
      emoji={texto(emoji)}
      clave={esClaveTruco(k) ? k : undefined}
      lineas={lineasCabecera(t) + lineasEnMargen(children)}
    >
      {children}
    </TrucoEditable>
  )
}

/** Trampa habitual del test. */
export function OjoExamen({ titulo, children }: ConHijos & { titulo?: Prop }) {
  const t = texto(titulo)
  return (
    <div
      className="t-caja t-ojo"
      role="note"
      aria-label={t ? `Ojo, examen: ${t}` : 'Ojo, examen'}
      data-margen={atributoMargen(lineasCabecera(t) + lineasEnMargen(children))}
    >
      <div className="t-cab">
        <Siren {...ICONO} />
        <span className="t-chip">Ojo examen</span>
        {t && <span className="t-cab-titulo">{t}</span>}
      </div>
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

/** Lista que entra entera o dato clave (su recuadro rojo). */
export function Importante({ titulo, children }: ConHijos & { titulo?: Prop }) {
  const t = texto(titulo) ?? 'Importante'
  return (
    <div
      className="t-caja t-importante"
      role="note"
      aria-label={`Importante: ${t}`}
      data-margen={atributoMargen(lineasCabecera(t) + lineasEnMargen(children))}
    >
      <div className="t-cab">
        <TriangleAlert {...ICONO} />
        <span className="t-cab-titulo">{t}</span>
      </div>
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

/** Recordatorio corto o conexión con otro tema. */
export function Recuerda({ children }: ConHijos) {
  return (
    <div
      className="t-caja t-recuerda"
      role="note"
      aria-label="Recuerda"
      data-margen={atributoMargen(lineasCabecera() + lineasEnMargen(children))}
    >
      <div className="t-cab">
        <span className="t-chip">
          <Flame {...ICONO} />
          Recuerda
        </span>
      </div>
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

/** Estructura o clasificación en árbol (su rotulador naranja). */
export function Esquema({ titulo, children }: ConHijos & { titulo?: Prop }) {
  const t = texto(titulo)
  return (
    <div className="t-esquema" role="group" aria-label={t ? `Esquema: ${t}` : 'Esquema'}>
      {t && <div className="t-esquema-raiz">{t}</div>}
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

/** Rejilla de fichas paralelas. */
export function Fichas({ children }: ConHijos) {
  return <div className="t-fichas">{children}</div>
}

/** Una ficha: zona, parque, clase ADR, vehículo… */
export function Ficha({ titulo, etiqueta, children }: ConHijos & { titulo?: Prop; etiqueta?: Prop }) {
  const t = texto(titulo)
  const e = texto(etiqueta)
  return (
    <div className="t-ficha t-col" role="group" aria-label={t}>
      {(t || e) && (
        <div className="t-cab">
          {t && <span className="t-cab-titulo">{t}</span>}
          {e && <span className="t-ficha-etiqueta">{e}</span>}
        </div>
      )}
      {children}
    </div>
  )
}

/** Procedimiento o fases: números dentro de llamas. */
export function Pasos({ children }: ConHijos) {
  return <div className="t-pasos">{children}</div>
}

/** «Repaso en 60 segundos». */
export function Repaso({ titulo, children }: ConHijos & { titulo?: Prop }) {
  const t = texto(titulo) ?? 'Repaso en 60 segundos'
  return (
    <section className="t-repaso" aria-label={t}>
      <div className="t-cab">
        <Timer {...ICONO} />
        {t}
      </div>
      <div className="t-cuerpo">{children}</div>
    </section>
  )
}

/** Guion de la exposición oral (Bloque II). */
export function Guion({ duracion, children }: ConHijos & { duracion?: Prop }) {
  const d = texto(duracion)
  return (
    <section className="t-caja t-guion" aria-label={d ? `Guion oral, ${d}` : 'Guion oral'}>
      <div className="t-cab">
        <span className="t-chip">
          <Mic {...ICONO} />
          Guion oral
        </span>
        {d && (
          <span className="t-guion-duracion">
            <Clock {...ICONO} />
            {d}
          </span>
        )}
      </div>
      <div className="t-cuerpo">{children}</div>
    </section>
  )
}

/** De dónde sale el texto y cuándo se revisó. */
export function Fuente({ actualizado, children }: ConHijos & { actualizado?: Prop }) {
  const a = texto(actualizado)
  return (
    <div className="t-fuente" role="note" aria-label="Fuente">
      <div className="t-cab">
        <BookOpen {...ICONO} />
        Fuente{a && ` · Revisado el ${a}`}
      </div>
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

// ── Pregunta tipo test ────────────────────────────────────────────────────────

const PreguntaContext = createContext<{ respondida: boolean } | null>(null)

const LETRAS = ['a', 'b', 'c', 'd', 'e', 'f']
const LETRA_INICIAL = /^([a-fA-F])\)/

type EstadoOpcion = 'acierto' | 'fallo' | 'correcta' | 'atenuada'

/** Primer texto de un árbol de hijos. */
function primerTexto(node: ReactNode): string {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) {
    for (const child of node) {
      const t = primerTexto(child as ReactNode)
      if (t.trim()) return t
    }
    return ''
  }
  if (isValidElement<ConHijos>(node)) return primerTexto(node.props.children)
  return ''
}

/**
 * «a) Texto» → «a)» en su propio <span> y el resto igual. No quita ni añade
 * caracteres: los subrayados de la opción siguen en su sitio.
 */
function separarLetra(children: ReactNode): ReactNode {
  const lista = Array.isArray(children) ? children : [children]
  const [primero, ...resto] = lista
  if (typeof primero !== 'string') return children
  const m = LETRA_INICIAL.exec(primero)
  if (!m) return children
  return createElement(
    Fragment,
    null,
    <span className="t-opcion-letra">{m[1]})</span>,
    primero.slice(m[0].length),
    ...resto,
  )
}

/** Marca de acierto o fallo dentro de una opción (no cuenta como texto del bloque). */
function MarcaOpcion({ estado }: { estado: EstadoOpcion | undefined }) {
  if (!estado || estado === 'atenuada') return null
  const props = { [ANNOTATION_UI_ATTR]: '', className: 't-opcion-estado' }
  if (estado === 'fallo') {
    return (
      <span {...props}>
        <X {...ICONO} />
        Tu respuesta
      </span>
    )
  }
  return (
    <span {...props}>
      <Check {...ICONO} />
      {estado === 'acierto' ? 'Correcta' : 'La correcta'}
    </span>
  )
}

/**
 * Pregunta tipo test: enunciado, lista de opciones a–d y <Explicacion>.
 * Cada opción es un botón (teclado: Tab y Enter o espacio). Al responder dice
 * si has acertado y abre la explicación; «Volver a intentarlo» lo reinicia.
 */
export function Pregunta({ respuesta, children }: ConHijos & { respuesta?: Prop }) {
  const correcta = texto(respuesta)?.charAt(0).toLowerCase() ?? null
  const [elegida, setElegida] = useState<string | null>(null)
  const primeraRef = useRef<HTMLButtonElement>(null)
  const respondida = elegida !== null
  const acierto = respondida && elegida === correcta

  function responder(letra: string) {
    if (respondida) return
    // Si se está seleccionando texto (para subrayar), no se responde.
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed) return
    setElegida(letra)
  }

  function reiniciar() {
    setElegida(null)
    requestAnimationFrame(() => primeraRef.current?.focus())
  }

  const hijos = Children.toArray(children)
  // La primera lista es la de las opciones.
  const posLista = hijos.findIndex((c) => isValidElement(c) && ['ul', 'ol'].includes(etiquetaDe(c.type) ?? ''))
  const contenido = hijos.map((child, pos) => {
    if (pos !== posLista || !isValidElement<ConHijos>(child)) return child
    const items = Children.toArray(child.props.children).filter((item) => isValidElement<ConHijos>(item))
    const opciones = items.map((item, indice) => {
      const letra = (LETRA_INICIAL.exec(primerTexto(item.props.children).trimStart())?.[1] ?? LETRAS[indice] ?? '?').toLowerCase()
      const estado: EstadoOpcion | undefined = !respondida
        ? undefined
        : letra === correcta
          ? letra === elegida
            ? 'acierto'
            : 'correcta'
          : letra === elegida
            ? 'fallo'
            : 'atenuada'
      // Se conserva el <li> (con su data-pid); dentro va el botón.
      return cloneElement(
        item as ReactElement<ConHijos>,
        undefined,
        <button
          ref={indice === 0 ? primeraRef : undefined}
          type="button"
          className="t-opcion"
          data-estado={estado}
          aria-disabled={respondida || undefined}
          aria-pressed={respondida ? letra === elegida : undefined}
          onClick={() => responder(letra)}
        >
          <span className="t-opcion-texto">{separarLetra(item.props.children)}</span>
          <MarcaOpcion estado={estado} />
        </button>,
      )
    })
    return (
      <Fragment key={child.key ?? 'opciones'}>
        {cloneElement(child, undefined, opciones)}
        <div className="t-pregunta-pie">
          <p className="t-pregunta-resultado" role="status" data-resultado={respondida ? (acierto ? 'acierto' : 'fallo') : undefined}>
            {!respondida
              ? ''
              : correcta === null
                ? 'Mira la explicación.'
                : acierto
                  ? '¡Correcto!'
                  : `No es esa: la correcta es la ${correcta}).`}
          </p>
          {respondida && (
            <button type="button" className="t-pregunta-repetir" onClick={reiniciar}>
              <RotateCcw {...ICONO} />
              Volver a intentarlo
            </button>
          )}
        </div>
      </Fragment>
    )
  })

  return (
    <PreguntaContext.Provider value={{ respondida }}>
      <div className="t-pregunta" role="group" aria-label="Pregunta de test">
        <div className="t-cab">
          <span className="t-chip">
            <span className="t-pregunta-num">Pregunta</span>
          </span>
        </div>
        <div className="t-cuerpo">{contenido}</div>
      </div>
    </PreguntaContext.Provider>
  )
}

/** Explicación de una Pregunta: se abre al responder. */
export function Explicacion({ children }: ConHijos) {
  const ctx = useContext(PreguntaContext)
  return (
    <div className="t-explicacion" hidden={ctx ? !ctx.respondida : undefined}>
      <div className="t-cab">
        <span className="t-chip">Explicación</span>
      </div>
      <div className="t-cuerpo">{children}</div>
    </div>
  )
}

// ── Listas ────────────────────────────────────────────────────────────────────

type ListaProps = ConHijos & Record<string, unknown>

/** <ul> del tema: con muchos elementos cortos lleva data-columnas (dos columnas en modo amplio). */
export function ListaUl({ children, ...props }: ListaProps) {
  return (
    <ul {...props} data-columnas={enDosColumnas(children) ? '' : undefined}>
      {children}
    </ul>
  )
}
ListaUl.displayName = 'Lista(ul)'

/** <ol> del tema (ver ListaUl). */
export function ListaOl({ children, ...props }: ListaProps) {
  return (
    <ol {...props} data-columnas={enDosColumnas(children) ? '' : undefined}>
      {children}
    </ol>
  )
}
ListaOl.displayName = 'Lista(ol)'

// ── En línea ──────────────────────────────────────────────────────────────────
// Solo envuelven su texto: no añaden caracteres (los subrayados cuentan
// posiciones dentro del párrafo).

/** Fecha, plazo, porcentaje o cantidad. */
export function Cifra({ children }: ConHijos) {
  return <span className="t-cifra">{children}</span>
}

/** Palabra núcleo de un artículo o definición. */
export function Concepto({ children }: ConHijos) {
  return <span className="concepto">{children}</span>
}

/** Palabra que cambian en el test. */
export function Trampa({ children }: ConHijos) {
  return <span className="trampa">{children}</span>
}
