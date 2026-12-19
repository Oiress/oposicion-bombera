import { Children, isValidElement, type ReactNode } from 'react'

/*
 * Modo amplio «libro con margen» (estilos en visor.css):
 *
 *  - Los recuadros cortos (mnemotecnias, «Ojo examen», normativa, «Recuerda»,
 *    «Importante») y los añadidos cortos de la usuaria van a una columna de
 *    margen, a la altura del bloque detrás del que están en el tema. Llevan
 *    `data-margen`; el CSS decide si de verdad salen al margen (solo con sitio
 *    y en modo amplio).
 *  - Las listas de muchos elementos cortos llevan `data-columnas` y se reparten
 *    en dos columnas.
 *
 * Las dos cosas se deciden aquí, al pintar, a partir del contenido (no midiendo
 * la página): así no hay saltos al cargar ni al cambiar el tamaño.
 */

/** Caracteres por línea que caben, más o menos, en un recuadro del margen. */
const CARACTERES_POR_LINEA = 32
/** Un recuadro de más líneas que estas se queda en la columna del texto. */
export const LINEAS_MAX_MARGEN = 15

/** Etiqueta HTML de un elemento del MDX (también de los bloques anotables y las listas). */
export function etiquetaDe(tipo: unknown): string | null {
  if (typeof tipo === 'string') return tipo
  const nombre = (tipo as { displayName?: string } | null)?.displayName
  const m = nombre ? /\((\w+)\)$/.exec(nombre) : null
  return m ? m[1] : null
}

type Props = { children?: ReactNode; className?: unknown; 'data-pid'?: unknown }

/** Cosas que no caben en el margen: tablas, fórmulas de bloque, imágenes… */
const NO_CABEN = new Set(['table', 'thead', 'tbody', 'tr', 'td', 'th', 'img', 'svg', 'figure', 'pre', 'iframe', 'video'])

function clase(props: Props): string {
  return typeof props.className === 'string' ? props.className : ''
}

/** Longitud del texto de un árbol (las fórmulas en línea cuentan como una palabra). */
export function longitudTexto(node: ReactNode): number {
  if (typeof node === 'string') return node.length
  if (typeof node === 'number') return String(node).length
  if (Array.isArray(node)) return node.reduce<number>((n, c) => n + longitudTexto(c as ReactNode), 0)
  if (!isValidElement<Props>(node)) return 0
  if (/\bkatex\b/.test(clase(node.props))) return 6
  return longitudTexto(node.props.children)
}

/** ¿Lleva algo que no cabe en el margen (tabla, fórmula de bloque, imagen…)? */
function llevaAlgoGrande(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => llevaAlgoGrande(c as ReactNode))
  if (!isValidElement<Props>(node)) return false
  const tag = etiquetaDe(node.type)
  if ((tag && NO_CABEN.has(tag)) || /\bkatex-display\b/.test(clase(node.props))) return true
  return llevaAlgoGrande(node.props.children)
}

/**
 * Líneas que ocuparía en el margen el contenido de un recuadro, o Infinity si
 * lleva algo que no cabe (tabla, fórmula de bloque, imagen).
 */
export function lineasEnMargen(children: ReactNode): number {
  if (llevaAlgoGrande(children)) return Infinity
  let lineas = 0
  let bloques = 0
  let sueltos = 0

  function recorrer(node: ReactNode) {
    if (typeof node === 'string' || typeof node === 'number') {
      sueltos += String(node).trim().length
      return
    }
    if (Array.isArray(node)) {
      node.forEach((c) => recorrer(c as ReactNode))
      return
    }
    if (!isValidElement<Props>(node)) return
    if (node.props['data-pid'] && !tieneBloques(node.props.children)) {
      // Un párrafo o elemento de lista: sus líneas y un poco de separación.
      const sangria = etiquetaDe(node.type) === 'li' ? 3 : 0
      lineas += Math.max(1, Math.ceil(longitudTexto(node.props.children) / (CARACTERES_POR_LINEA - sangria))) + 0.4
      bloques++
      return
    }
    Children.toArray(node.props.children).forEach(recorrer)
  }

  Children.toArray(children).forEach(recorrer)
  if (bloques === 0) lineas = Math.ceil(sueltos / CARACTERES_POR_LINEA)
  return lineas
}

function tieneBloques(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => tieneBloques(c as ReactNode))
  if (!isValidElement<Props>(node)) return false
  if (node.props['data-pid']) return true
  return tieneBloques(node.props.children)
}

/** Líneas en el margen de un texto en Markdown sencillo (añadidos y mnemotecnias propias). */
export function lineasDeTexto(texto: string): number {
  return texto
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .reduce((n, l) => n + Math.max(1, Math.ceil(l.length / CARACTERES_POR_LINEA)) + 0.2, 0)
}

/** Líneas de la cabecera de un recuadro (rótulo y título). */
export function lineasCabecera(titulo?: string): number {
  return 1.5 + (titulo ? Math.ceil(titulo.length / CARACTERES_POR_LINEA) : 0)
}

/** ¿Va al margen un recuadro con estas líneas? (atributo data-margen) */
export function atributoMargen(lineas: number): '' | undefined {
  return lineas <= LINEAS_MAX_MARGEN ? '' : undefined
}

// ── Listas en dos columnas ────────────────────────────────────────────────────

/** Mínimo de elementos para repartir una lista. */
const ELEMENTOS_MIN = 6
/** Un elemento «corto» tiene menos caracteres que estos… */
const CORTO = 60
/** …y casi todos (esta proporción) tienen que serlo… */
const PROPORCION_CORTOS = 0.8
/** …sin que ninguno pase de esto. */
const LARGO_MAX = 120

function llevaLista(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some((c) => llevaLista(c as ReactNode))
  if (!isValidElement<Props>(node)) return false
  const tag = etiquetaDe(node.type)
  if (tag === 'ul' || tag === 'ol' || (tag && NO_CABEN.has(tag))) return true
  return llevaLista(node.props.children)
}

/** ¿Se reparte esta lista en dos columnas? (muchos elementos cortos y sin listas dentro) */
export function enDosColumnas(children: ReactNode): boolean {
  const items = Children.toArray(children).filter((c) => isValidElement<Props>(c))
  if (items.length < ELEMENTOS_MIN) return false
  let cortos = 0
  for (const item of items) {
    const hijos = item.props.children
    if (llevaLista(hijos)) return false
    const n = longitudTexto(hijos)
    if (n > LARGO_MAX) return false
    if (n < CORTO) cortos++
  }
  return cortos / items.length >= PROPORCION_CORTOS
}
