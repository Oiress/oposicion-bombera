// Compila los temas MDX privados y los sube al bucket privado temas-privados:
// el tema (sin preguntas) y, aparte, su test.
//
//   node --env-file=.env.local scripts/subir-temas.mts [--oposicion=consorcio] [--tema=general-01]
//   node --env-file=.env.local scripts/subir-temas.mts --simular [--salida=C:\ruta]
//
// Lee <TEMAS_PRIVADOS_DIR>/<oposicion>/<bloque>-<NN>.mdx. TEMAS_PRIVADOS_DIR
// es opcional: por defecto, la subcarpeta publicar de la carpeta privada, que
// a su vez es, por defecto, ../temas-web-privado junto al repositorio. Desde
// una copia de trabajo (git worktree) hay que definir TEMAS_WEB_PRIVADO_DIR.
//
// Para cada fichero:
//   1. valida el frontmatter (oposicion, bloque, numero, titulo,
//      titulo_oficial, actualizado) y que cuadra con el nombre del fichero;
//   2. compila el MDX (next-mdx-remote/serialize 6, remark-gfm, remark-math,
//      rehype-katex, data-pid estables, id en los encabezados, clave estable
//      en cada <Truco>) y valida que solo usa componentes de la guía de
//      estilo. Las <Pregunta> y el
//      encabezado «Ponte a prueba» se separan: el tema (formato 2) sale sin
//      ellas y las preguntas van al JSON de test (formato 1);
//   3. sin --simular: busca el tema por (oposición, bloque, número), sube al
//      bucket, con la clave de servidor, el test (<oposicion>/tests/<slug>.json)
//      y el tema (<oposicion>/<slug>.json) y actualiza la fila (published,
//      storage_path, tests_storage_path, num_preguntas, content_updated_at).
//      Si el tema ya no tiene preguntas, borra su test anterior.
//      Con --simular: no toca la base de datos ni el almacén; usa el slug del
//      catálogo y deja los JSON en una carpeta local privada
//      (<salida>\<oposicion>\ y <salida>\<oposicion>\tests\).
//
// Si un fichero falla, no se sube y se sigue con los demás. Termina con código
// 1 si alguno falló.

import fs from 'node:fs'
import path from 'node:path'
import { leerCatalogo, oposicionesConCatalogo, temaDelCatalogo } from './lib/catalogo.mjs'
import { carpetaPrivada, fallar, leerArgumentos, ocultar, RAIZ } from './lib/entorno.mjs'
import { compilarTema, FORMATO_CLAVE_TRUCO, normalizar } from './lib/mdx-tema.mjs'
import { construirTest } from './lib/preguntas.mjs'
import { BUCKET, clienteServicio } from './lib/supabase-servicio.mjs'

const MAX_BYTES = 10 * 1024 * 1024 // file_size_limit del bucket (0007)
const MAX_PREGUNTAS = 500 // temas.num_preguntas (0009)
const FICHERO = /^([a-z0-9]+(?:-[a-z0-9]+)*)-(\d{2})\.mdx$/

const args = leerArgumentos(['oposicion', 'tema', 'simular', 'salida'])
const simular = Boolean(args.simular)
const raiz = process.env.TEMAS_PRIVADOS_DIR?.trim() || path.join(carpetaPrivada(), 'publicar')
if (!fs.existsSync(raiz)) fallar(`No existe la carpeta de temas: ${raiz}`)

const conCatalogo = oposicionesConCatalogo()
const oposiciones = typeof args.oposicion === 'string'
  ? [args.oposicion]
  : fs.readdirSync(raiz).filter((d) => fs.statSync(path.join(raiz, d)).isDirectory() && conCatalogo.includes(d)).sort()
for (const o of oposiciones) if (!conCatalogo.includes(o)) fallar(`No hay catálogo para "${o}" (supabase/catalogo/${o}.json).`)
if (!oposiciones.length) fallar(`No hay carpetas de oposiciones con catálogo en ${raiz}`)

const salidaSimulacion = typeof args.salida === 'string' ? path.resolve(args.salida) : path.join(carpetaPrivada(), 'simulacion')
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

type Resultado = { fichero: string, ok: boolean, detalle: string, preguntas?: number, trucos?: number }
type Fila = { id: number, slug: string, storage_path: string | null, tests_storage_path: string | null }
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
  // Claves de los <Truco> (ediciones_truco, 0010): formato y sin repetir.
  const claves = new Set<string>()
  for (const t of compilado.trucos) {
    if (!FORMATO_CLAVE_TRUCO.test(t.clave)) errores.push(`línea ${t.linea}: clave de <Truco> con formato inesperado (${t.clave})`)
    if (claves.has(t.clave)) errores.push(`línea ${t.linea}: clave de <Truco> repetida (${t.clave})`)
    claves.add(t.clave)
  }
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
  let fila: Fila | null = null
  if (servicio) {
    const bloqueId = ids.bloques?.get(bloque)
    if (!ids.oposicion || !bloqueId) {
      resultados.push({ fichero: etiqueta, ok: false, detalle: `la oposición o el bloque "${bloque}" no están en la base de datos: ejecuta cargar-catalogo` })
      return
    }
    const r = await servicio.cliente.from('temas').select('id, slug, storage_path, tests_storage_path')
      .eq('oposicion_id', ids.oposicion).eq('bloque_id', bloqueId).eq('numero', numero).maybeSingle()
    if (r.error || !r.data) {
      const sin0009 = r.error && /tests_storage_path/.test(r.error.message)
      resultados.push({
        fichero: etiqueta,
        ok: false,
        detalle: sin0009
          ? 'falta la migración 0009 (temas.tests_storage_path): aplícala antes con aplicar-migraciones'
          : r.error ? ocultar(r.error.message) : 'el tema no está en la base de datos: ejecuta cargar-catalogo',
      })
      return
    }
    fila = r.data as Fila
    slug = fila.slug
  }

  // Test (formato 1): solo si el tema tiene preguntas.
  const conTest = compilado.preguntas.length > 0
  const t = construirTest(
    { oposicion, slug, titulo: fm.titulo, bloque: fm.bloque, numero: fm.numero, actualizado: fm.actualizado },
    compilado.preguntas,
  )
  if (conTest && t.errores.length) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: t.errores.join(' | ') })
    return
  }
  if (compilado.preguntas.length > MAX_PREGUNTAS) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: `tiene ${compilado.preguntas.length} preguntas (máximo ${MAX_PREGUNTAS})` })
    return
  }
  if (!conTest) console.log(`  aviso ${etiqueta}: no tiene preguntas: se publica sin test`)

  // Tema (formato 2): sin «Ponte a prueba» ni <Pregunta>.
  const json = {
    formato: 2,
    oposicion,
    slug,
    titulo: fm.titulo,
    actualizado: fm.actualizado,
    // Solo las claves conocidas del frontmatter, ya validadas.
    mdx: { ...compilado.mdx, frontmatter: { ...fm } },
    indice: compilado.indice,
    preguntas: compilado.preguntas.length,
  }
  const cuerpo = JSON.stringify(json)
  const cuerpoTest = conTest ? JSON.stringify(t.test) : null
  for (const [que, c] of [['tema', cuerpo], ['test', cuerpoTest]] as const) {
    const b = c === null ? 0 : Buffer.byteLength(c)
    if (b > MAX_BYTES) {
      resultados.push({ fichero: etiqueta, ok: false, detalle: `el JSON del ${que} ocupa ${b} bytes (máximo ${MAX_BYTES})` })
      return
    }
  }
  const storagePath = `${oposicion}/${slug}.json`
  const testsPath = conTest ? `${oposicion}/tests/${slug}.json` : null
  const kib = (c: string | null) => `${((c === null ? 0 : Buffer.byteLength(c)) / 1024).toFixed(0)} KiB`
  const tam = `${kib(cuerpo)}, ${compilado.indice.length} entradas de índice, ${compilado.trucos.length} trucos; ` +
    (conTest ? `test ${kib(cuerpoTest)}, ${compilado.preguntas.length} preguntas` : 'sin test')

  if (!servicio || !fila) {
    const destino = path.join(salidaSimulacion, storagePath)
    fs.mkdirSync(path.dirname(destino), { recursive: true })
    fs.writeFileSync(destino, cuerpo)
    const destinoTest = path.join(salidaSimulacion, oposicion, 'tests', `${slug}.json`)
    if (testsPath && cuerpoTest !== null) {
      fs.mkdirSync(path.dirname(destinoTest), { recursive: true })
      fs.writeFileSync(destinoTest, cuerpoTest)
    } else if (fs.existsSync(destinoTest)) {
      fs.rmSync(destinoTest) // como en el almacén: un tema sin preguntas no deja test viejo
    }
    resultados.push({ fichero: etiqueta, ok: true, detalle: `simulado -> ${storagePath}${testsPath ? ` + ${testsPath}` : ''} (${tam})`, preguntas: compilado.preguntas.length, trucos: compilado.trucos.length })
    return
  }

  const subir = (ruta: string, c: string) => servicio.cliente.storage.from(BUCKET).upload(ruta, c, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '60',
  })
  // Primero el test y luego el tema: si algo falla, la fila sigue apuntando a
  // lo anterior, que sigue en el almacén.
  if (testsPath && cuerpoTest !== null) {
    const r = await subir(testsPath, cuerpoTest)
    if (r.error) {
      resultados.push({ fichero: etiqueta, ok: false, detalle: `no se pudo subir el test: ${ocultar(r.error.message)}` })
      return
    }
  }
  const subida = await subir(storagePath, cuerpo)
  if (subida.error) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: `no se pudo subir: ${ocultar(subida.error.message)}` })
    return
  }
  const act = await servicio.cliente.from('temas')
    .update({
      published: true,
      storage_path: storagePath,
      tests_storage_path: testsPath,
      num_preguntas: compilado.preguntas.length,
      content_updated_at: new Date().toISOString(),
    })
    .eq('id', fila.id).select('id')
  if (act.error) {
    resultados.push({ fichero: etiqueta, ok: false, detalle: `subido, pero no se pudo actualizar el tema: ${ocultar(act.error.message)}` })
    return
  }
  // Objetos que ya no usa la fila: el tema si cambió de ruta y el test si
  // cambió de ruta o el tema se ha quedado sin preguntas.
  const viejos = [
    fila.storage_path && fila.storage_path !== storagePath ? fila.storage_path : null,
    fila.tests_storage_path && fila.tests_storage_path !== testsPath ? fila.tests_storage_path : null,
  ].filter((x): x is string => Boolean(x))
  if (!testsPath && !viejos.includes(`${oposicion}/tests/${slug}.json`)) viejos.push(`${oposicion}/tests/${slug}.json`)
  if (viejos.length) {
    // remove() no falla si el objeto no existe.
    const r = await servicio.cliente.storage.from(BUCKET).remove(viejos)
    if (r.error) console.log(`  aviso ${etiqueta}: no se pudieron borrar los objetos anteriores ${viejos.join(', ')}`)
  }
  resultados.push({ fichero: etiqueta, ok: true, detalle: `publicado -> ${storagePath}${testsPath ? ` + ${testsPath}` : ''} (${tam})`, preguntas: compilado.preguntas.length, trucos: compilado.trucos.length })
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
const preguntas = resultados.reduce((n, r) => n + (r.preguntas ?? 0), 0)
const conTest = resultados.filter((r) => r.ok && r.preguntas).length
const trucos = resultados.reduce((n, r) => n + (r.trucos ?? 0), 0)
console.log(`\n${resultados.length - fallos} bien, ${fallos} con errores. ${conTest} tests con ${preguntas} preguntas en total. ${trucos} trucos con clave.`)
// exitCode y no process.exit(): ver scripts/lib/entorno.mjs.
if (fallos) process.exitCode = 1
