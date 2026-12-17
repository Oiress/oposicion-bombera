// Compila los temas MDX privados y los sube al bucket privado temas-privados.
//
//   node --env-file=.env.local scripts/subir-temas.mts [--oposicion=consorcio] [--tema=general-01]
//   node --env-file=.env.local scripts/subir-temas.mts --simular [--salida=C:\ruta]
//
// Lee <TEMAS_PRIVADOS_DIR>\<oposicion>\<bloque>-<NN>.mdx. TEMAS_PRIVADOS_DIR
// es opcional (por defecto C:\Users\sergi\Documents\temas-web-privado\publicar).
//
// Para cada fichero:
//   1. valida el frontmatter (oposicion, bloque, numero, titulo,
//      titulo_oficial, actualizado) y que cuadra con el nombre del fichero;
//   2. compila el MDX (next-mdx-remote/serialize 6, remark-gfm, remark-math,
//      rehype-katex, data-pid estables, id en los encabezados) y valida que
//      solo usa componentes de la guía de estilo;
//   3. sin --simular: busca el tema por (oposición, bloque, número), sube el
//      JSON al bucket con la clave de servidor y actualiza la fila
//      (published, storage_path, content_updated_at).
//      Con --simular: no toca la base de datos ni el almacén; usa el slug del
//      catálogo y deja los JSON en una carpeta local privada.
//
// Si un fichero falla, no se sube y se sigue con los demás. Termina con código
// 1 si alguno falló.

import fs from 'node:fs'
import path from 'node:path'
import { leerCatalogo, oposicionesConCatalogo, temaDelCatalogo } from './lib/catalogo.mjs'
import { CARPETA_PRIVADA, fallar, leerArgumentos, ocultar, RAIZ } from './lib/entorno.mjs'
import { compilarTema, normalizar } from './lib/mdx-tema.mjs'
import { BUCKET, clienteServicio } from './lib/supabase-servicio.mjs'

const MAX_BYTES = 10 * 1024 * 1024 // file_size_limit del bucket (0007)
const FICHERO = /^([a-z0-9]+(?:-[a-z0-9]+)*)-(\d{2})\.mdx$/

const args = leerArgumentos(['oposicion', 'tema', 'simular', 'salida'])
const simular = Boolean(args.simular)
const raiz = process.env.TEMAS_PRIVADOS_DIR?.trim() || path.join(CARPETA_PRIVADA, 'publicar')
if (!fs.existsSync(raiz)) fallar(`No existe la carpeta de temas: ${raiz}`)

const conCatalogo = oposicionesConCatalogo()
const oposiciones = typeof args.oposicion === 'string'
  ? [args.oposicion]
  : fs.readdirSync(raiz).filter((d) => fs.statSync(path.join(raiz, d)).isDirectory() && conCatalogo.includes(d)).sort()
for (const o of oposiciones) if (!conCatalogo.includes(o)) fallar(`No hay catálogo para "${o}" (supabase/catalogo/${o}.json).`)
if (!oposiciones.length) fallar(`No hay carpetas de oposiciones con catálogo en ${raiz}`)

const salidaSimulacion = typeof args.salida === 'string' ? path.resolve(args.salida) : path.join(CARPETA_PRIVADA, 'simulacion')
const dentroDelRepo = (p: string) => (path.resolve(p).toLowerCase() + path.sep).startsWith(RAIZ.toLowerCase() + path.sep)
if (dentroDelRepo(raiz)) fallar('Los temas privados no pueden estar dentro del repositorio (es público).')
if (simular && dentroDelRepo(salidaSimulacion)) fallar('La carpeta de salida no puede estar dentro del repositorio: los temas son privados.')

const servicio = simular ? null : clienteServicio()
if (servicio) console.log(`Clave de servidor: ${servicio.tipoClave === 'secreta' ? 'secreta (sb_secret_…)' : 'service_role (JWT)'}`)
else console.log(`SIMULACIÓN: no se toca Supabase. Los JSON van a ${salidaSimulacion}`)

type Frontmatter = {
  oposicion: string
  bloque: string
  numero: number
  titulo: string
  titulo_oficial: string
  actualizado: string
}

function validarFrontmatter(fm: Record<string, unknown>, oposicion: string, bloque: string, numero: number): { fm?: Frontmatter, errores: string[], avisos: string[] } {
  const errores: string[] = []
  const avisos: string[] = []
  const texto = (k: string) => typeof fm[k] === 'string' && (fm[k] as string).trim().length > 0
  for (const k of ['oposicion', 'bloque', 'titulo', 'titulo_oficial']) if (!texto(k)) errores.push(`frontmatter: falta "${k}" (texto)`)
  if (fm.oposicion !== oposicion) errores.push(`frontmatter: oposicion "${fm.oposicion}" no cuadra con la carpeta "${oposicion}"`)
  if (fm.bloque !== bloque) errores.push(`frontmatter: bloque "${fm.bloque}" no cuadra con el nombre del fichero ("${bloque}")`)
  if (fm.numero !== numero) errores.push(`frontmatter: numero ${JSON.stringify(fm.numero)} no cuadra con el nombre del fichero (${numero})`)
  let actualizado = ''
  const a = fm.actualizado
  if (a instanceof Date && !Number.isNaN(a.getTime())) actualizado = a.toISOString().slice(0, 10)
  else if (typeof a === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a) && !Number.isNaN(Date.parse(a))) actualizado = a
  else errores.push('frontmatter: "actualizado" debe ser una fecha AAAA-MM-DD')
  const conocidas = ['oposicion', 'bloque', 'numero', 'titulo', 'titulo_oficial', 'actualizado']
  const otras = Object.keys(fm).filter((k) => !conocidas.includes(k))
  if (otras.length) avisos.push(`frontmatter: claves desconocidas (se ignoran): ${otras.join(', ')}`)
  if (errores.length) return { errores, avisos }
  return {
    fm: {
      oposicion, bloque, numero,
      titulo: (fm.titulo as string).trim(),
      titulo_oficial: (fm.titulo_oficial as string).trim(),
      actualizado,
    },
    errores, avisos,
  }
}

type Resultado = { fichero: string, ok: boolean, detalle: string }
const resultados: Resultado[] = []

async function procesar(oposicion: string, fichero: string, ids: { oposicion?: string, bloques?: Map<string, string> }) {
  const m = FICHERO.exec(fichero)!
  const bloque = m[1]
  const numero = Number(m[2])
  const ruta = path.join(raiz, oposicion, fichero)
  const etiqueta = `${oposicion}/${fichero}`
  const catalogo = leerCatalogo(oposicion)
  const delCatalogo = temaDelCatalogo(catalogo, bloque, numero)

  const fuente = fs.readFileSync(ruta, 'utf8')
  let compilado
  try {
    compilado = await compilarTema(fuente)
  } catch (e) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: `no compila: ${ocultar(e instanceof Error ? e.message : e).split('\n')[0]}` })
    return
  }
  const v = validarFrontmatter(compilado.mdx.frontmatter, oposicion, bloque, numero)
  const errores = [...v.errores, ...compilado.errores]
  const avisos = [...v.avisos, ...compilado.avisos]
  if (!delCatalogo) errores.push(`no existe ${bloque} n.º ${numero} en supabase/catalogo/${oposicion}.json`)
  else if (v.fm && normalizar(v.fm.titulo_oficial) !== normalizar(delCatalogo.tema.titulo_oficial)) {
    avisos.push('titulo_oficial no coincide con el del catálogo (se publica igual; revisa cuál es el literal)')
  }
  for (const a of avisos) console.log(`  aviso ${etiqueta}: ${a}`)
  if (errores.length || !v.fm || !delCatalogo) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: errores.join(' | ') })
    return
  }
  const fm = v.fm

  // Fila del tema (o, al simular, el slug del catálogo)
  let slug = delCatalogo.tema.slug
  let fila: { id: number, slug: string, storage_path: string | null } | null = null
  if (servicio) {
    const bloqueId = ids.bloques?.get(bloque)
    if (!ids.oposicion || !bloqueId) {
      resultados.push({ fichero: etiqueta, ok: false, detalle: `la oposición o el bloque "${bloque}" no están en la base de datos: ejecuta cargar-catalogo` })
      return
    }
    const r = await servicio.cliente.from('temas').select('id, slug, storage_path')
      .eq('oposicion_id', ids.oposicion).eq('bloque_id', bloqueId).eq('numero', numero).maybeSingle()
    if (r.error || !r.data) {
      resultados.push({ fichero: etiqueta, ok: false, detalle: r.error ? r.error.message : 'el tema no está en la base de datos: ejecuta cargar-catalogo' })
      return
    }
    fila = r.data as { id: number, slug: string, storage_path: string | null }
    slug = fila.slug
  }

  const json = {
    formato: 1,
    oposicion,
    slug,
    titulo: fm.titulo,
    actualizado: fm.actualizado,
    // Solo las claves conocidas del frontmatter, ya validadas.
    mdx: { ...compilado.mdx, frontmatter: { ...fm } },
    indice: compilado.indice,
  }
  const cuerpo = JSON.stringify(json)
  const bytes = Buffer.byteLength(cuerpo)
  if (bytes > MAX_BYTES) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: `el JSON ocupa ${bytes} bytes (máximo ${MAX_BYTES})` })
    return
  }
  const storagePath = `${oposicion}/${slug}.json`
  const tam = `${(bytes / 1024).toFixed(0)} KiB, ${compilado.indice.length} entradas de índice`

  if (!servicio || !fila) {
    const destino = path.join(salidaSimulacion, storagePath)
    fs.mkdirSync(path.dirname(destino), { recursive: true })
    fs.writeFileSync(destino, cuerpo)
    resultados.push({ fichero: etiqueta, ok: true, detalle: `simulado -> ${storagePath} (${tam})` })
    return
  }

  const subida = await servicio.cliente.storage.from(BUCKET).upload(storagePath, cuerpo, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '60',
  })
  if (subida.error) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: `no se pudo subir: ${ocultar(subida.error.message)}` })
    return
  }
  const act = await servicio.cliente.from('temas')
    .update({ published: true, storage_path: storagePath, content_updated_at: new Date().toISOString() })
    .eq('id', fila.id).select('id')
  if (act.error) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: `subido, pero no se pudo actualizar el tema: ${ocultar(act.error.message)}` })
    return
  }
  if (fila.storage_path && fila.storage_path !== storagePath) {
    const r = await servicio.cliente.storage.from(BUCKET).remove([fila.storage_path])
    if (r.error) console.log(`  aviso ${etiqueta}: no se pudo borrar el objeto anterior ${fila.storage_path}`)
  }
  resultados.push({ fichero: etiqueta, ok: true, detalle: `publicado -> ${storagePath} (${tam})` })
}

for (const oposicion of oposiciones) {
  const dir = path.join(raiz, oposicion)
  if (!fs.existsSync(dir)) { console.log(`\n${oposicion}: no hay carpeta ${dir}`); continue }
  let ficheros = fs.readdirSync(dir).filter((f) => f.endsWith('.mdx')).sort()
  const raros = ficheros.filter((f) => !FICHERO.test(f))
  for (const f of raros) console.log(`  se ignora ${oposicion}/${f}: el nombre debe ser <bloque>-<NN>.mdx`)
  ficheros = ficheros.filter((f) => FICHERO.test(f))
  if (typeof args.tema === 'string') ficheros = ficheros.filter((f) => f === `${args.tema}.mdx`)
  console.log(`\n${oposicion}: ${ficheros.length} temas`)

  const ids: { oposicion?: string, bloques?: Map<string, string> } = {}
  if (servicio) {
    const o = await servicio.cliente.from('oposiciones').select('id').eq('slug', oposicion).maybeSingle()
    if (o.error) fallar('No se pudo leer la oposición.', o.error.message)
    if (o.data) {
      ids.oposicion = (o.data as { id: string }).id
      const b = await servicio.cliente.from('bloques').select('id, slug').eq('oposicion_id', ids.oposicion)
      if (b.error) fallar('No se pudieron leer los bloques.', b.error.message)
      ids.bloques = new Map(((b.data ?? []) as { id: string, slug: string }[]).map((x) => [x.slug, x.id]))
    }
  }
  for (const f of ficheros) await procesar(oposicion, f, ids)
}

console.log('\nRESULTADO')
for (const r of resultados) console.log(`  ${r.ok ? 'OK   ' : 'FALLO'} ${r.fichero}: ${r.detalle}`)
const fallos = resultados.filter((r) => !r.ok).length
console.log(`\n${resultados.length - fallos} bien, ${fallos} con errores.`)
// exitCode y no process.exit(): ver scripts/lib/entorno.mjs.
if (fallos) process.exitCode = 1
