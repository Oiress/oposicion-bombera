'use client'

import {
  Children,
  Component,
  Fragment,
  createContext,
  createElement,
  isValidElement,
  memo,
  useContext,
  useId,
  useMemo,
  type ElementType,
  type ErrorInfo,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { MDXRemote, type MDXRemoteSerializeResult } from 'next-mdx-remote'
import type { MDXComponents } from 'mdx/types'
import { cn } from '@/lib/utils'
import { COMPONENTES_EXTRA } from './componentes-extra'
import { ListaOl, ListaUl } from './componentes-mdx'
import { NoteMarginIcon } from './note-margin-icon'
import { HighlightedContent } from './highlight-renderer'
import { HuecoInsertos } from './insertos'
import { RanuraRepasoEncabezado } from './ranura-repaso'

// ── Bloques anotables ─────────────────────────────────────────────────────────
//
// Cada bloque del tema (p, li, h2…h4, blockquote, table y los párrafos de
// dentro de los componentes) llega del almacén con un `data-pid` estable. Los
// subrayados, las notas y el progreso se guardan contra ese id.
//
// Detrás de cada bloque va su <HuecoInsertos>: los textos e imágenes que la
// usuaria ha añadido ahí y, al elegir dónde añadir, el punto de inserción. En
// los <li> va dentro (al final), porque un <ul> solo admite <li>.

interface AnnotationContextValue {
  temaId: number
  canAnnotate: boolean
}

export const AnnotationContext = createContext<AnnotationContextValue | null>(null)

type BlockProps = HTMLAttributes<HTMLElement> & { 'data-pid'?: string; children?: ReactNode }

/** ¿El primer hijo con contenido es otro bloque anotable? (p. ej. <blockquote><p>) */
function startsWithAnnotatableBlock(children: ReactNode): boolean {
  for (const child of Children.toArray(children)) {
    if (typeof child === 'string' && child.trim() === '') continue
    return isValidElement<{ 'data-pid'?: string }>(child) && !!child.props['data-pid']
  }
  return false
}

function makeAnnotatableBlock(tag: string, renderAs: ElementType = tag as ElementType) {
  const Tag = renderAs
  const isHeading = /^h[1-6]$/.test(tag)
  function AnnotatableBlock({ children, className, ...props }: BlockProps) {
    const ctx = useContext(AnnotationContext)
    const labelId = useId()
    const pid = props['data-pid']
    if (!pid || !ctx?.canAnnotate) {
      return (
        <Tag className={className} {...props}>
          {children}
        </Tag>
      )
    }
    const icon = (
      <NoteMarginIcon
        pid={pid}
        temaId={ctx.temaId}
        onlyIfNote={startsWithAnnotatableBlock(children)}
      />
    )
    const content = <HighlightedContent pid={pid}>{children}</HighlightedContent>
    const hueco = <HuecoInsertos pid={pid} />
    if (isHeading) {
      // El nombre accesible del encabezado es solo su texto, sin el
      // "Ver nota" del botón ni la ranura del repaso que lleva dentro.
      return (
        <>
          <Tag className={cn('group/block', className)} {...props} aria-labelledby={labelId}>
            {icon}
            <span id={labelId}>{content}</span>
            <RanuraRepasoEncabezado temaId={ctx.temaId} ancla={typeof props.id === 'string' ? props.id : undefined} />
          </Tag>
          {hueco}
        </>
      )
    }
    if (tag === 'li') {
      return (
        <Tag className={cn('group/block', className)} {...props}>
          {icon}
          {content}
          {hueco}
        </Tag>
      )
    }
    return (
      <>
        <Tag className={cn('group/block', className)} {...props}>
          {icon}
          {content}
        </Tag>
        {hueco}
      </>
    )
  }
  AnnotatableBlock.displayName = `AnnotatableBlock(${tag})`
  return AnnotatableBlock
}

/**
 * Tabla anotable. El botón de nota no puede ir dentro de <table>, así que va
 * en un envoltorio (que además da scroll horizontal a las tablas anchas). El
 * data-pid se queda en la tabla: los offsets de los subrayados son de su texto.
 */
function AnnotatableTable({ children, className, ...props }: BlockProps) {
  const ctx = useContext(AnnotationContext)
  const pid = props['data-pid']
  if (!pid || !ctx?.canAnnotate) {
    return (
      <div className="tema-tabla">
        <table className={className} {...props}>
          {children}
        </table>
      </div>
    )
  }
  return (
    <>
      <div className="tema-tabla group/block">
        <NoteMarginIcon pid={pid} temaId={ctx.temaId} />
        <table className={className} {...props}>
          <HighlightedContent pid={pid}>{children}</HighlightedContent>
        </table>
      </div>
      <HuecoInsertos pid={pid} />
    </>
  )
}

const AnnotatableH2 = makeAnnotatableBlock('h2')

/**
 * «## 3. Título»: el número del apartado va en una insignia. Se conservan
 * todos los caracteres («3», «. » oculto a la vista y el resto) para que los
 * subrayados del encabezado sigan en su sitio.
 */
function numerarApartado(children: ReactNode): ReactNode {
  const lista = Array.isArray(children) ? children : [children]
  const [primero, ...resto] = lista
  if (typeof primero !== 'string') return children
  const m = /^(\d+)(\.\s+)/.exec(primero)
  if (!m) return children
  return createElement(
    Fragment,
    null,
    <span className="t-h2-num">{m[1]}</span>,
    <span className="sr-only">{m[2]}</span>,
    primero.slice(m[0].length),
    ...(resto as ReactNode[]),
  )
}

function ApartadoH2({ children, ...props }: BlockProps) {
  return <AnnotatableH2 {...props}>{numerarApartado(children)}</AnnotatableH2>
}

const BASE_COMPONENTS: MDXComponents = {
  p: makeAnnotatableBlock('p'),
  // El título de la página ya es el <h1>: el h1 del MDX baja a <h2>.
  h1: makeAnnotatableBlock('h1', 'h2'),
  h2: ApartadoH2,
  h3: makeAnnotatableBlock('h3'),
  h4: makeAnnotatableBlock('h4'),
  h5: makeAnnotatableBlock('h5'),
  h6: makeAnnotatableBlock('h6'),
  li: makeAnnotatableBlock('li'),
  // Listas: con muchos elementos cortos se reparten en dos columnas (modo amplio).
  ul: ListaUl,
  ol: ListaOl,
  blockquote: makeAnnotatableBlock('blockquote'),
  table: AnnotatableTable,
}

// ── Componentes que faltan ────────────────────────────────────────────────────

/**
 * Nombres de componentes que usa el MDX compilado. MDX genera, para cada
 * componente que no es una etiqueta HTML,
 *   if (!Nombre) _missingMdxReference("Nombre", true)
 * y lanzaría un error al pintar si nadie lo da.
 */
export function referencedComponents(compiledSource: string): string[] {
  const names = new Set<string>()
  for (const match of compiledSource.matchAll(/_missingMdxReference\("([^"]+)",\s*true/g)) {
    names.add(match[1])
  }
  return [...names]
}

/** Sustituto de un componente que esta versión de la web no tiene. */
function componenteAusente(name: string) {
  function ComponenteAusente({ children }: { children?: ReactNode }) {
    return (
      <div className="mdx-componente-ausente" data-componente-ausente={name}>
        {children}
      </div>
    )
  }
  ComponenteAusente.displayName = `ComponenteAusente(${name})`
  return ComponenteAusente
}

// ── Runtime de JSX ────────────────────────────────────────────────────────────

/**
 * El MDX compilado pide al runtime `jsx`/`jsxs` (compilado en producción) o
 * `jsxDEV` (compilado en desarrollo), y next-mdx-remote le da el runtime del
 * modo en que corre la web. Si no coinciden, el tema no se pintaría: se
 * adapta la primera línea del código para pedir lo que sí hay.
 *
 * Los tres reciben (tipo, props, key) en las mismas posiciones, pero `jsxs`
 * significa «hijos estáticos»: en desarrollo se traduce a jsxDEV(…, true) y no
 * a jsxDEV(…) a secas, o React tomaría cada lista de hijos del MDX por una
 * lista dinámica y avisaría de que les falta `key`.
 */
const RUNTIME_NAMES = new Set(['jsx', 'jsxs', 'jsxDEV'])

function adaptRuntime(compiledSource: string): string {
  const isProductionWeb = process.env.NODE_ENV === 'production'
  return compiledSource.replace(/const \{([^}]*)\} = arguments\[0\];/, (statement, inner: string) => {
    const entries = inner
      .split(',')
      .map((entry) => entry.split(':').map((part) => part.trim()))
      .filter((entry): entry is [string, string] => entry.length === 2 && !!entry[0] && !!entry[1])
    const pedidos = entries.filter(([name]) => RUNTIME_NAMES.has(name))
    if (pedidos.length === 0) return statement
    const resto = entries.filter(([name]) => !RUNTIME_NAMES.has(name)).map(([name, alias]) => `${name}: ${alias}`)

    if (isProductionWeb) {
      if (pedidos.every(([name]) => name !== 'jsxDEV')) return statement
      const defs = pedidos.map(([name, alias]) =>
        name === 'jsxDEV'
          ? `const ${alias} = (t, p, k, s) => (s ? _mdxJsxs : _mdxJsx)(t, p, k);`
          : `const ${alias} = ${name === 'jsxs' ? '_mdxJsxs' : '_mdxJsx'};`,
      )
      return `const {${[...resto, 'jsx: _mdxJsx', 'jsxs: _mdxJsxs'].join(', ')}} = arguments[0];${defs.join('')}`
    }

    const defs = pedidos.map(([name, alias]) =>
      name === 'jsxDEV'
        ? `const ${alias} = _mdxJsxDEV;`
        : `const ${alias} = (t, p, k) => _mdxJsxDEV(t, p, k, ${name === 'jsxs'});`,
    )
    return `const {${[...resto, 'jsxDEV: _mdxJsxDEV'].join(', ')}} = arguments[0];${defs.join('')}`
  })
}

// ── Error al pintar ───────────────────────────────────────────────────────────

class MdxErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[tema] No se ha podido pintar el contenido:', error, info.componentStack)
  }

  render() {
    if (this.state.failed) {
      return (
        <p role="alert" className="text-destructive">
          No se ha podido mostrar el contenido de este tema. Prueba a recargar la página; si sigue
          pasando, hay que volver a subir el tema.
        </p>
      )
    }
    return this.props.children
  }
}

// ── Contenido del tema ────────────────────────────────────────────────────────

interface TemaMdxProps {
  source: MDXRemoteSerializeResult
  /** Recibe los componentes que faltan (para el aviso). */
  missing: string[]
}

/** El MDX solo se vuelve a renderizar si cambia el contenido. */
export const TemaMdx = memo(function TemaMdx({ source, missing }: TemaMdxProps) {
  const components = useMemo<MDXComponents>(() => {
    const all: MDXComponents = { ...BASE_COMPONENTS, ...COMPONENTES_EXTRA }
    for (const name of missing) {
      if (!name.includes('.')) all[name] = componenteAusente(name)
    }
    return all
  }, [missing])
  const compiledSource = useMemo(() => adaptRuntime(source.compiledSource), [source.compiledSource])

  return (
    <MdxErrorBoundary>
      <MDXRemote
        compiledSource={compiledSource}
        frontmatter={source.frontmatter}
        scope={source.scope}
        components={components}
      />
    </MdxErrorBoundary>
  )
})

/** Componentes que el tema usa y la web no tiene (calculado una vez por contenido). */
export function useMissingComponents(compiledSource: string): string[] {
  return useMemo(() => {
    const available = new Set([...Object.keys(BASE_COMPONENTS), ...Object.keys(COMPONENTES_EXTRA)])
    return referencedComponents(compiledSource).filter((name) => !available.has(name))
  }, [compiledSource])
}
