// @ts-check
// Preguntas de test de un tema: se separan del MDX al compilar.
//
// El tema se publica SIN preguntas (formato 2) y las preguntas van a un JSON
// de test aparte (formato 1). Los .mdx no se tocan: todo pasa aquí.
//
//   - remarkSepararPreguntas: plugin remark que, dentro de serialize(), quita
//     del árbol todas las <Pregunta> y el encabezado «Ponte a prueba» (así no
//     llegan ni al contenido compilado ni al índice) y guarda el markdown de
//     cada pregunta (enunciado, opciones y explicación).
//   - compilarPreguntas: pasa ese markdown a HTML con unified + remark-gfm +
//     remark-math + rehype-katex + rehype-stringify. remark-rehype no deja
//     pasar HTML crudo (allowDangerousHtml desactivado).
//   - idsDePreguntas: id estable de cada pregunta.
//
// Forma de una pregunta en el .mdx (ver docs/temas-privados.md):
//
//   <Pregunta respuesta="c">
//
//   ¿Enunciado…?
//
//   - a) Opción
//   - b) Opción
//   - c) Opción
//   - d) Opción
//
//   <Explicacion>
//
//   Texto.
//
//   </Explicacion>
//
//   </Pregunta>
//
// Las explicaciones citan letras («la b) era…»): el orden de las opciones se
// conserva siempre.

import { createHash } from 'node:crypto'
import rehypeKatex from 'rehype-katex'
import rehypeStringify from 'rehype-stringify'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'

export const LETRAS = ['a', 'b', 'c', 'd']

/**
 * @typedef {{ linea: number, respuesta: string, enunciadoMd: string, opciones: { letra: string, md: string }[], explicacionMd: string }} PreguntaFuente
 * @typedef {{ letra: string, html: string }} Opcion
 * @typedef {{ linea: number, respuesta: string, enunciadoMd: string, enunciado: string, opciones: Opcion[], explicacion: string }} PreguntaCompilada
 * @typedef {{ id: string, n: number, enunciado: string, opciones: Opcion[], respuesta: string, explicacion: string }} PreguntaTest
 */

/** @param {string} s */
function normalizar(s) {
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Texto plano de un nodo mdast (para reconocer el encabezado).
 * @param {any} nodo
 * @returns {string}
 */
function textoDe(nodo) {
  if (!nodo) return ''
  if (typeof nodo.value === 'string' && (nodo.type === 'text' || nodo.type === 'inlineCode')) return nodo.value
  if (Array.isArray(nodo.children)) return nodo.children.map(textoDe).join('')
  return ''
}

/** @param {any} nodo */
const esPontePrueba = (nodo) => nodo.type === 'heading' && normalizar(textoDe(nodo)).replace(/[.:!¡]/g, '') === 'ponte a prueba'

/** @param {any} nodo */
const esPregunta = (nodo) => (nodo.type === 'mdxJsxFlowElement' || nodo.type === 'mdxJsxTextElement') && nodo.name === 'Pregunta'

/**
 * Primer nodo MDX (componente o expresión) dentro de un nodo, si lo hay.
 * @param {any} nodo
 * @returns {any}
 */
function primerMdx(nodo) {
  if (!nodo) return null
  if (/^mdx/.test(nodo.type)) return nodo
  for (const h of nodo.children ?? []) {
    const m = primerMdx(h)
    if (m) return m
  }
  return null
}

/**
 * Plugin remark (para serialize): separa las preguntas del tema.
 * @param {{ errores: string[], avisos: string[], lineasFrontmatter: number, preguntas: PreguntaFuente[] }} salida
 */
export function remarkSepararPreguntas(salida) {
  return () => (/** @type {any} */ arbol, /** @type {{ value: unknown }} */ fichero) => {
    // vfile-matter ya quitó el frontmatter: las posiciones son de este texto.
    const fuente = String(fichero.value)
    /** @param {any} nodo */
    const linea = (nodo) => (nodo.position ? nodo.position.start.line + salida.lineasFrontmatter : 0)
    /** @param {any} a @param {any} b */
    const trozo = (a, b) => fuente.slice(a.position.start.offset, b.position.end.offset).trim()

    /** @param {any} nodo @param {number} n */
    const leer = (nodo, n) => {
      const donde = `línea ${linea(nodo)}: pregunta ${n}`
      const errores = /** @type {string[]} */ ([])
      if (nodo.type !== 'mdxJsxFlowElement') {
        salida.errores.push(`${donde}: <Pregunta> debe ir en su propio bloque (con líneas en blanco alrededor)`)
        return
      }
      const attr = (nodo.attributes ?? []).find((/** @type {any} */ a) => a.type === 'mdxJsxAttribute' && a.name === 'respuesta')
      const respuesta = typeof attr?.value === 'string' ? attr.value.trim().toLowerCase() : ''
      if (!LETRAS.includes(respuesta)) errores.push(`respuesta="${attr?.value ?? ''}" debe ser a, b, c o d`)

      const hijos = /** @type {any[]} */ (nodo.children ?? [])
      const iExp = hijos.findIndex((h) => h.type === 'mdxJsxFlowElement' && h.name === 'Explicacion')
      const otros = hijos.filter((h, i) => i !== iExp && /^mdx/.test(h.type))
      if (otros.length) errores.push(`dentro de <Pregunta> solo se admite <Explicacion> (hay ${otros[0].name ? `<${otros[0].name}>` : 'una expresión {…}'})`)
      if (iExp === -1) errores.push('falta <Explicacion>')
      else if (hijos.filter((h) => h.type === 'mdxJsxFlowElement' && h.name === 'Explicacion').length > 1) errores.push('hay más de una <Explicacion>')
      else if (iExp !== hijos.length - 1) errores.push('<Explicacion> debe ir al final de la pregunta')

      const fin = iExp === -1 ? hijos.length : iExp
      const iLista = fin - 1
      const lista = hijos[iLista]
      if (!lista || lista.type !== 'list' || lista.ordered) errores.push('las opciones deben ser una lista «- a) …» justo antes de <Explicacion>')
      const enunciadoNodos = lista?.type === 'list' ? hijos.slice(0, iLista) : []
      if (!enunciadoNodos.length) errores.push('falta el enunciado (antes de las opciones)')

      /** @type {{ letra: string, md: string }[]} */
      const opciones = []
      if (lista?.type === 'list') {
        const items = /** @type {any[]} */ (lista.children ?? [])
        if (items.length !== 4) errores.push(`tiene ${items.length} opciones (deben ser 4: a, b, c y d)`)
        items.forEach((item, k) => {
          const c = /** @type {any[]} */ (item.children ?? [])
          if (c.length !== 1 || c[0].type !== 'paragraph') {
            errores.push(`la opción ${k + 1} debe ser un solo párrafo`)
            return
          }
          if (primerMdx(c[0])) {
            errores.push(`la opción ${k + 1} lleva un componente o una expresión {…}`)
            return
          }
          const md = trozo(c[0], c[0])
          const m = /^([a-zA-Z])\)\s*/.exec(md)
          const letra = m ? m[1].toLowerCase() : ''
          if (letra !== LETRAS[k]) errores.push(`la opción ${k + 1} debe empezar por «${LETRAS[k]}) »`)
          const resto = m ? md.slice(m[0].length).trim() : md
          if (!resto) errores.push(`la opción ${LETRAS[k] ?? k + 1}) está vacía`)
          opciones.push({ letra: LETRAS[k] ?? letra, md: resto })
        })
      }

      for (const e of enunciadoNodos) if (primerMdx(e)) { errores.push('el enunciado lleva un componente o una expresión {…}'); break }
      const enunciadoMd = enunciadoNodos.length ? trozo(enunciadoNodos[0], enunciadoNodos[enunciadoNodos.length - 1]) : ''

      let explicacionMd = ''
      if (iExp !== -1) {
        const c = /** @type {any[]} */ (hijos[iExp].children ?? [])
        if (c.some((h) => primerMdx(h))) errores.push('la explicación lleva un componente o una expresión {…}')
        else {
          if (c.length) explicacionMd = trozo(c[0], c[c.length - 1])
          if (!explicacionMd) errores.push('la explicación está vacía')
        }
      }

      if (errores.length) {
        for (const e of errores) salida.errores.push(`${donde}: ${e}`)
        return
      }
      salida.preguntas.push({ linea: linea(nodo), respuesta, enunciadoMd, opciones, explicacionMd })
    }

    let n = 0
    /** @param {any} padre */
    const visitar = (padre) => {
      if (!Array.isArray(padre.children)) return
      /** @type {any[]} */
      const quedan = []
      let seccion = 0 // nivel del encabezado «Ponte a prueba» en el que estamos (0: fuera)
      for (const hijo of padre.children) {
        if (esPregunta(hijo)) {
          leer(hijo, ++n)
          continue
        }
        if (esPontePrueba(hijo)) {
          seccion = hijo.depth
          continue
        }
        if (seccion) {
          if (hijo.type === 'heading' && hijo.depth <= seccion) seccion = 0
          else if (hijo.type === 'mdxJsxFlowElement' && hijo.name === 'Fuente') seccion = 0
          else if (!/^mdx(Flow|Text)Expression$/.test(hijo.type)) {
            salida.avisos.push(`línea ${linea(hijo)}: en «Ponte a prueba» hay algo que no es una <Pregunta>: se queda al final del tema`)
          }
        }
        visitar(hijo)
        quedan.push(hijo)
      }
      padre.children = quedan
    }
    visitar(arbol)
  }
}

// ── HTML de las preguntas ───────────────────────────────────────────────────

const ENLACE_PERMITIDO = /^(https?:\/\/|mailto:|#)/i

/**
 * Revisa el HTML generado: sin imágenes ni enlaces raros (el validador del
 * MDX ya los rechaza; esto es una segunda barrera).
 * @param {any} nodo
 * @param {string[]} errores
 */
function revisarHast(nodo, errores) {
  if (nodo.type === 'element') {
    if (nodo.tagName === 'img') errores.push('imágenes no permitidas')
    if (nodo.tagName === 'a' && !ENLACE_PERMITIDO.test(String(nodo.properties?.href ?? ''))) errores.push('enlace no permitido')
    if (nodo.tagName === 'script' || nodo.tagName === 'iframe' || nodo.tagName === 'style') errores.push(`<${nodo.tagName}> no permitido`)
  }
  for (const h of nodo.children ?? []) revisarHast(h, errores)
}

/** @param {any} nodo @returns {string} */
const textoHast = (nodo) => (nodo.type === 'text' ? nodo.value : (nodo.children ?? []).map(textoHast).join(''))

/**
 * Plugin rehype (después de rehype-katex): en línea quita el <p> envolvente;
 * siempre revisa el resultado.
 * @param {{ enLinea: boolean, errores: string[] }} estado
 */
function rehypeRevisar(estado) {
  return () => (/** @type {any} */ arbol) => {
    if (estado.enLinea) {
      const bloques = arbol.children.filter((/** @type {any} */ h) => !(h.type === 'text' && !h.value.trim()))
      if (bloques.length !== 1 || bloques[0].type !== 'element' || bloques[0].tagName !== 'p') {
        estado.errores.push('una opción debe ser un solo párrafo')
      } else {
        arbol.children = bloques[0].children
      }
    }
    revisarHast(arbol, estado.errores)
    const conFormula = JSON.stringify(arbol).includes('katex')
    if (!textoHast(arbol).trim() && !conFormula) estado.errores.push('queda vacío')
  }
}

/**
 * Markdown → HTML con remark-gfm, remark-math, rehype-katex y rehype-stringify.
 * remark-rehype va sin allowDangerousHtml: el HTML crudo se descarta.
 * En línea: sin el <p> envolvente (debe ser un solo párrafo).
 * @param {string} md
 * @param {boolean} enLinea
 * @returns {Promise<{ html: string, errores: string[] }>}
 */
async function aHtml(md, enLinea) {
  const estado = { enLinea, errores: /** @type {string[]} */ ([]) }
  const fichero = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkRehype)
    .use(rehypeKatex)
    .use(rehypeRevisar(estado))
    .use(rehypeStringify)
    .process(md)
  // rehype-katex avisa (y pinta la fórmula en rojo) si no la entiende.
  for (const m of fichero.messages) estado.errores.push(`fórmula: ${m.reason}`)
  return { html: String(fichero.value).trim(), errores: estado.errores }
}

/**
 * Pasa a HTML las preguntas separadas por remarkSepararPreguntas.
 * @param {PreguntaFuente[]} preguntas
 * @returns {Promise<{ preguntas: PreguntaCompilada[], errores: string[] }>}
 */
export async function compilarPreguntas(preguntas) {
  const errores = /** @type {string[]} */ ([])
  /** @type {PreguntaCompilada[]} */
  const salida = []
  for (const [i, p] of preguntas.entries()) {
    const donde = `línea ${p.linea}: pregunta ${i + 1}`
    const enunciado = await aHtml(p.enunciadoMd, false)
    const explicacion = await aHtml(p.explicacionMd, false)
    const opciones = []
    const malas = [...enunciado.errores.map((e) => `enunciado: ${e}`), ...explicacion.errores.map((e) => `explicación: ${e}`)]
    for (const o of p.opciones) {
      const r = await aHtml(o.md, true)
      malas.push(...r.errores.map((e) => `opción ${o.letra}): ${e}`))
      opciones.push({ letra: o.letra, html: r.html })
    }
    if (malas.length) {
      for (const e of malas) errores.push(`${donde}: ${e}`)
      continue
    }
    salida.push({
      linea: p.linea,
      respuesta: p.respuesta,
      enunciadoMd: p.enunciadoMd,
      enunciado: enunciado.html,
      opciones,
      explicacion: explicacion.html,
    })
  }
  return { preguntas: salida, errores }
}

// ── Identificadores ─────────────────────────────────────────────────────────

/**
 * Enunciado normalizado para el id: minúsculas, espacios colapsados y sin el
 * prefijo de lista («- », «1. », «1) ») si lo hubiera.
 * @param {string} md
 */
export function normalizarEnunciado(md) {
  return normalizar(md.trim().replace(/^(?:[-*+]|\d{1,3}[.)])\s+/, ''))
}

/**
 * id = <slug>:<10 hex de sha256 del enunciado normalizado>; si dos coinciden
 * dentro del tema, la segunda lleva -2, la tercera -3… No depende del orden
 * de las demás preguntas.
 * @param {string} slug
 * @param {{ enunciadoMd: string }[]} preguntas
 */
export function idsDePreguntas(slug, preguntas) {
  const vistos = new Map()
  return preguntas.map((p) => {
    const h = createHash('sha256').update(normalizarEnunciado(p.enunciadoMd)).digest('hex').slice(0, 10)
    const n = (vistos.get(h) ?? 0) + 1
    vistos.set(h, n)
    return n === 1 ? `${slug}:${h}` : `${slug}:${h}-${n}`
  })
}

/** Formato del id de una pregunta (el mismo que valida 0009_tests.sql). */
export const ID_PREGUNTA = /^[a-z0-9]+(-[a-z0-9]+)*:[0-9a-f]{10}(-[0-9]+)?$/

/**
 * JSON de test (formato 1) y su validación final.
 * @param {{ oposicion: string, slug: string, titulo: string, bloque: string, numero: number, actualizado: string }} meta
 * @param {PreguntaCompilada[]} preguntas
 */
export function construirTest(meta, preguntas) {
  const errores = /** @type {string[]} */ ([])
  if (!preguntas.length) errores.push('el test no tiene preguntas')
  const ids = idsDePreguntas(meta.slug, preguntas)
  /** @type {PreguntaTest[]} */
  const lista = preguntas.map((p, i) => ({
    id: ids[i],
    n: i + 1,
    enunciado: p.enunciado,
    opciones: p.opciones.map((o) => ({ letra: o.letra, html: o.html })),
    respuesta: p.respuesta,
    explicacion: p.explicacion,
  }))
  for (const p of lista) {
    const donde = `pregunta ${p.n}`
    if (!ID_PREGUNTA.test(p.id) || p.id.length > 100) errores.push(`${donde}: id no válido (${p.id})`)
    if (p.opciones.length !== 4 || p.opciones.some((o, k) => o.letra !== LETRAS[k] || !o.html.trim())) errores.push(`${donde}: deben ser 4 opciones a–d, en orden y no vacías`)
    if (!LETRAS.includes(p.respuesta)) errores.push(`${donde}: respuesta no válida`)
    if (!p.enunciado.trim()) errores.push(`${donde}: enunciado vacío`)
    if (!p.explicacion.trim()) errores.push(`${donde}: explicación vacía`)
  }
  const test = {
    formato: 1,
    oposicion: meta.oposicion,
    slug: meta.slug,
    titulo: meta.titulo,
    bloque: meta.bloque,
    numero: meta.numero,
    actualizado: meta.actualizado,
    preguntas: lista,
  }
  return { test, errores }
}
