// @ts-check
// Lectura y validación de supabase/catalogo/<oposicion>.json.
//
// El catálogo solo contiene la organización y los títulos OFICIALES de cada
// temario (publicados en boletines). Nunca contenido de los temas.

import fs from 'node:fs'
import path from 'node:path'
import { RAIZ } from './entorno.mjs'

export const DIR_CATALOGO = path.join(RAIZ, 'supabase', 'catalogo')
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/**
 * @typedef {{ numero: number, slug: string, titulo: string, titulo_oficial: string, slug_anterior?: string }} TemaCatalogo
 * @typedef {{ slug: string, titulo: string, descripcion?: string, orden: number, temas: TemaCatalogo[] }} BloqueCatalogo
 * @typedef {{ slug: string, nombre: string, organismo?: string, descripcion?: string, orden: number, estado: 'activa' | 'en_preparacion' }} OposicionCatalogo
 * @typedef {{ formato: 1, oposicion: OposicionCatalogo, fuente?: string, bloques: BloqueCatalogo[] }} Catalogo
 */

/** Slugs de las oposiciones con catálogo. */
export function oposicionesConCatalogo() {
  return fs
    .readdirSync(DIR_CATALOGO)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .sort()
}

/**
 * Lee y valida un catálogo. Lanza un Error con todos los problemas encontrados.
 * @param {string} oposicion
 * @returns {Catalogo}
 */
export function leerCatalogo(oposicion) {
  const fichero = path.join(DIR_CATALOGO, `${oposicion}.json`)
  if (!fs.existsSync(fichero)) throw new Error(`No existe el catálogo ${path.relative(RAIZ, fichero)}`)
  /** @type {Catalogo} */
  const c = JSON.parse(fs.readFileSync(fichero, 'utf8'))
  /** @type {string[]} */
  const errores = []
  const texto = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim().length > 0

  if (c.formato !== 1) errores.push('formato debe ser 1')
  if (!c.oposicion || c.oposicion.slug !== oposicion) errores.push(`oposicion.slug debe ser "${oposicion}"`)
  if (!texto(c.oposicion?.nombre)) errores.push('falta oposicion.nombre')
  if (!['activa', 'en_preparacion'].includes(c.oposicion?.estado)) errores.push('oposicion.estado: activa o en_preparacion')
  if (!Array.isArray(c.bloques) || !c.bloques.length) errores.push('no hay bloques')

  const slugsBloque = new Set()
  const slugsTema = new Set()
  const anteriores = new Set()
  for (const b of c.bloques ?? []) {
    if (!SLUG.test(b.slug ?? '')) errores.push(`bloque con slug no válido: ${b.slug}`)
    if (slugsBloque.has(b.slug)) errores.push(`bloque repetido: ${b.slug}`)
    slugsBloque.add(b.slug)
    if (!texto(b.titulo)) errores.push(`bloque ${b.slug}: falta titulo`)
    if (!Number.isInteger(b.orden)) errores.push(`bloque ${b.slug}: orden debe ser entero`)
    const numeros = new Set()
    for (const t of b.temas ?? []) {
      const id = `${b.slug} n.º ${t.numero}`
      if (!Number.isInteger(t.numero) || t.numero < 1) errores.push(`${id}: numero debe ser entero positivo`)
      if (numeros.has(t.numero)) errores.push(`${id}: número repetido`)
      numeros.add(t.numero)
      const prefijo = `${b.slug}-${String(t.numero).padStart(2, '0')}-`
      if (!SLUG.test(t.slug ?? '') || !t.slug.startsWith(prefijo) || t.slug.length > 80) {
        errores.push(`${id}: slug "${t.slug}" debe tener la forma ${prefijo}<palabra>`)
      }
      if (slugsTema.has(t.slug)) errores.push(`${id}: slug repetido ${t.slug}`)
      slugsTema.add(t.slug)
      if (!texto(t.titulo)) errores.push(`${id}: falta titulo`)
      if (!texto(t.titulo_oficial)) errores.push(`${id}: falta titulo_oficial`)
      if (t.slug_anterior !== undefined) {
        if (!SLUG.test(t.slug_anterior)) errores.push(`${id}: slug_anterior no válido`)
        if (anteriores.has(t.slug_anterior)) errores.push(`${id}: slug_anterior repetido ${t.slug_anterior}`)
        anteriores.add(t.slug_anterior)
      }
    }
  }
  if (errores.length) throw new Error(`Catálogo ${oposicion} no válido:\n  - ${errores.join('\n  - ')}`)
  return c
}

/**
 * Orden global de un tema dentro de su oposición: bloque.orden * 100 + numero.
 * @param {BloqueCatalogo} bloque
 * @param {TemaCatalogo} tema
 */
export function ordenDe(bloque, tema) {
  return bloque.orden * 100 + tema.numero
}

/**
 * Busca un tema del catálogo por bloque y número.
 * @param {Catalogo} catalogo
 * @param {string} bloque
 * @param {number} numero
 */
export function temaDelCatalogo(catalogo, bloque, numero) {
  const b = catalogo.bloques.find((x) => x.slug === bloque)
  const t = b?.temas.find((x) => x.numero === numero)
  return b && t ? { bloque: b, tema: t } : null
}
