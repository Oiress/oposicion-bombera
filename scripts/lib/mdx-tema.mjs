// @ts-check
// Compilación de un tema MDX al JSON del almacén (formato 1).
//
//   - serialize() de next-mdx-remote/serialize 6.0.0, con blockJS (por defecto),
//     remark-gfm, remark-math y rehype-katex;
//   - un validador remark: solo los componentes de la guía de estilo, props de
//     texto, sin HTML suelto, sin imágenes y sin enlaces raros;
//   - un plugin rehype que pone data-pid estable a cada bloque anotable y id a
//     los encabezados, y que construye el índice.
//
// Se compila en modo producción (jsx/jsxs de react/jsx-runtime): es lo que usa
// la web publicada. Ver docs/temas-privados.md.

import { createHash } from 'node:crypto'
import { serialize } from 'next-mdx-remote/serialize'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

/** Componentes de la guía de estilo y sus props conocidas. */
export const COMPONENTES = {
  Epigrafes: ['fuente'],
  Normativa: [],
  Articulo: ['n', 'ley', 'titulo', 'literal'],
  Truco: ['titulo', 'emoji'],
  OjoExamen: ['titulo'],
  Importante: ['titulo'],
  Recuerda: [],
  Esquema: ['titulo'],
  Fichas: [],
  Ficha: ['titulo', 'etiqueta'],
  Pasos: [],
  Repaso: ['titulo'],
  Pregunta: ['respuesta'],
  Explicacion: [],
  Guion: ['duracion'],
  Fuente: ['actualizado'],
  Cifra: [],
  Concepto: [],
  Trampa: [],
}

/** Etiquetas que reciben data-pid. */
const ANOTABLES = new Set(['p', 'li', 'h2', 'h3', 'h4', 'blockquote', 'table'])
const ENCABEZADOS = { h2: 2, h3: 3, h4: 4 }

/**
 * Texto de un nodo hast o mdast (incluye el contenido de componentes en línea
 * y el código TeX de las fórmulas, porque se calcula antes de rehype-katex).
 * @param {any} nodo
 * @returns {string}
 */
function textoDe(nodo) {
  if (!nodo) return ''
  if (nodo.type === 'text' || nodo.type === 'inlineCode') return nodo.value ?? ''
  if (Array.isArray(nodo.children)) return nodo.children.map(textoDe).join(' ')
  return ''
}

/** @param {string} s */
export function normalizar(s) {
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** @param {string} s */
function limpio(s) {
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * Identificador de encabezado: minúsculas, sin tildes, palabras unidas por guiones.
 * @param {string} s
 */
export function slugEncabezado(s) {
  const base = s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return base || 'seccion'
}

/**
 * data-pid estable: hash del texto normalizado (y de la etiqueta) más el orden
 * de aparición entre los bloques con el mismo texto. Cambiar un párrafo solo
 * cambia el pid de ese párrafo; añadir o quitar otros no mueve los demás.
 *   p-<10 hex>      primera aparición
 *   p-<10 hex>-2    segunda aparición del mismo texto, etc.
 * @param {string} etiqueta
 * @param {string} texto
 * @param {Map<string, number>} vistos
 */
export function pidDe(etiqueta, texto, vistos) {
  const h = createHash('sha256').update(`${etiqueta}\n${normalizar(texto)}`).digest('hex').slice(0, 10)
  const n = (vistos.get(h) ?? 0) + 1
  vistos.set(h, n)
  return n === 1 ? `p-${h}` : `p-${h}-${n}`
}

/**
 * Plugin rehype: data-pid, id de encabezados e índice.
 * @param {{ indice: { id: string, texto: string, nivel: number }[] }} salida
 */
function rehypePids(salida) {
  return () => (/** @type {any} */ arbol) => {
    const pids = new Map()
    const ids = new Map()
    /** @param {any} nodo */
    const visitar = (nodo) => {
      if (nodo.type === 'element' && ANOTABLES.has(nodo.tagName)) {
        const texto = textoDe(nodo)
        nodo.properties = nodo.properties ?? {}
        nodo.properties.dataPid = pidDe(nodo.tagName, texto, pids)
        const nivel = /** @type {Record<string, number>} */ (ENCABEZADOS)[nodo.tagName]
        if (nivel) {
          const base = slugEncabezado(texto)
          const n = (ids.get(base) ?? 0) + 1
          ids.set(base, n)
          const id = n === 1 ? base : `${base}-${n}`
          nodo.properties.id = id
          salida.indice.push({ id, texto: limpio(texto), nivel })
        }
      }
      if (Array.isArray(nodo.children)) nodo.children.forEach(visitar)
    }
    visitar(arbol)
  }
}

/**
 * Plugin remark: valida lo que el visor sabe pintar sin riesgos.
 * @param {{ errores: string[], avisos: string[], lineasFrontmatter: number }} salida
 */
function remarkValidar(salida) {
  return () => (/** @type {any} */ arbol) => {
    /** @param {any} nodo */
    const donde = (nodo) =>
      nodo.position ? `línea ${nodo.position.start.line + salida.lineasFrontmatter}` : 'posición desconocida'
    /** @param {any} nodo */
    const visitar = (nodo) => {
      switch (nodo.type) {
        case 'mdxjsEsm':
          salida.errores.push(`${donde(nodo)}: import/export no permitido`)
          break
        case 'mdxFlowExpression':
        case 'mdxTextExpression':
          if (!/^\s*\/\*[\s\S]*\*\/\s*$/.test(nodo.value ?? '')) {
            salida.errores.push(`${donde(nodo)}: expresión {…} no permitida (solo comentarios {/* … */})`)
          }
          break
        case 'image':
        case 'imageReference':
          salida.errores.push(`${donde(nodo)}: imágenes no permitidas`)
          break
        case 'heading':
          if (nodo.depth === 1) salida.avisos.push(`${donde(nodo)}: no uses "# Título": la cabecera la pinta el visor`)
          if (nodo.depth > 4) salida.avisos.push(`${donde(nodo)}: encabezado de nivel ${nodo.depth}: no entra en el índice`)
          break
        case 'link':
        case 'definition':
          if (!/^(https?:\/\/|mailto:|#)/i.test(nodo.url ?? '')) {
            salida.errores.push(`${donde(nodo)}: enlace no permitido (${String(nodo.url).slice(0, 40)})`)
          }
          break
        case 'mdxJsxFlowElement':
        case 'mdxJsxTextElement': {
          const nombre = nodo.name ?? '(fragmento)'
          const props = /** @type {Record<string, string[]>} */ (COMPONENTES)[nombre]
          if (!props) {
            salida.errores.push(
              `${donde(nodo)}: <${nombre}> no está permitido` +
                (/^[a-z]/.test(nombre) ? ' (nada de HTML suelto)' : ' (no es un componente de la guía)'),
            )
            return // no se revisa lo que hay dentro: ya está rechazado
          }
          for (const a of nodo.attributes ?? []) {
            if (a.type !== 'mdxJsxAttribute') {
              salida.errores.push(`${donde(nodo)}: <${nombre}> con {...props} no permitido`)
            } else if (a.value !== null && typeof a.value !== 'string') {
              salida.errores.push(`${donde(nodo)}: <${nombre} ${a.name}={…}>: las props solo pueden ser texto entre comillas`)
            } else if (!props.includes(a.name)) {
              salida.avisos.push(`${donde(nodo)}: <${nombre}> no conoce la prop "${a.name}"`)
            }
          }
          if (nodo.type === 'mdxJsxFlowElement' && (nodo.children ?? []).some((/** @type {{ type: string, value?: string }} */ h) => h.type === 'text' && h.value?.trim())) {
            salida.avisos.push(`${donde(nodo)}: <${nombre}> con texto pegado a la etiqueta: deja una línea en blanco para que sea anotable`)
          }
          break
        }
      }
      if (Array.isArray(nodo.children)) nodo.children.forEach(visitar)
    }
    visitar(arbol)
  }
}

/**
 * Compila un tema.
 * @param {string} fuente texto del .mdx (con frontmatter)
 * @returns {Promise<{
 *   mdx: { compiledSource: string, frontmatter: Record<string, unknown>, scope: Record<string, unknown> },
 *   indice: { id: string, texto: string, nivel: number }[],
 *   errores: string[],
 *   avisos: string[],
 * }>}
 */
export async function compilarTema(fuente) {
  // vfile-matter quita el frontmatter antes de compilar: las líneas de los
  // errores se corrigen para que apunten al fichero original.
  const fm = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/.exec(fuente)
  const salida = {
    indice: /** @type {{ id: string, texto: string, nivel: number }[]} */ ([]),
    errores: /** @type {string[]} */ ([]),
    avisos: /** @type {string[]} */ ([]),
    lineasFrontmatter: fm ? fm[0].split('\n').length - 1 : 0,
  }
  // process.env.NODE_ENV es de solo lectura en los tipos de Next.
  const env = /** @type {Record<string, string | undefined>} */ (process.env)
  const entornoAntes = env.NODE_ENV
  // serialize() decide jsx (producción) o jsxDEV (desarrollo) según NODE_ENV.
  env.NODE_ENV = 'production'
  try {
    const mdx = await serialize(fuente, {
      parseFrontmatter: true,
      blockJS: true,
      blockDangerousJS: true,
      mdxOptions: {
        remarkPlugins: [remarkValidar(salida), remarkGfm, remarkMath],
        rehypePlugins: [rehypePids(salida), rehypeKatex],
      },
    })
    return {
      mdx: { compiledSource: mdx.compiledSource, frontmatter: mdx.frontmatter, scope: {} },
      indice: salida.indice,
      errores: salida.errores,
      avisos: salida.avisos,
    }
  } finally {
    if (entornoAntes === undefined) delete env.NODE_ENV
    else env.NODE_ENV = entornoAntes
  }
}
