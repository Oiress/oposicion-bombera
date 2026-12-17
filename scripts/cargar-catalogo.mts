// Carga el catálogo (supabase/catalogo/*.json) en la base de datos SIN BORRAR NADA.
//
//   node --env-file=.env.local scripts/cargar-catalogo.mts [--oposicion=consorcio] [--simular]
//   node --env-file=.env.local scripts/cargar-catalogo.mts --oposicion=consorcio --retirar-sobrantes
//
// Necesita NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (sb_secret_… o
// la service_role antigua). Requiere las migraciones 0006 a 0008.
//
// Para cada oposición:
//   - crea o actualiza la oposición y sus bloques;
//   - para cada tema del catálogo busca su fila, en este orden:
//       1. por (bloque, número);
//       2. por slug;
//       3. por slug_anterior, entre las filas que aún no tienen bloque (las
//          del temario antiguo, que 0006 pasó al Consorcio): así se conservan
//          las notas, resúmenes y progreso que ya colgaban de ellas;
//     y actualiza bloque, número, slug, títulos y orden. Si no la encuentra,
//     la crea sin publicar. NUNCA toca published, preview_for_free,
//     storage_path, tests_storage_path, num_preguntas ni content_updated_at
//     de los temas del catálogo (los pone subir-temas).
//   - "Sobrantes": filas de la oposición que no corresponden a ningún tema del
//     catálogo. Se listan y se ocultan (published = false y sin bloque, así la
//     web no las muestra), pero NO se borran.
//   - Con --retirar-sobrantes: muestra qué filas se borrarían y cuántas notas,
//     resúmenes, dibujos, progresos, tests hechos, añadidos, mnemotecnias
//     editadas, apartados del taller y elementos del planificador arrastrarían
//     (se borran en cascada), pide confirmación escribiendo BORRAR y solo
//     entonces las borra, junto con sus objetos del almacén: el tema, su test
//     y las imágenes de los añadidos (bucket material-personal).

import readline from 'node:readline/promises'
import { leerCatalogo, oposicionesConCatalogo, ordenDe } from './lib/catalogo.mjs'
import type { Catalogo } from './lib/catalogo.mjs'
import { fallar, leerArgumentos } from './lib/entorno.mjs'
import { BUCKET, BUCKET_PERSONAL, clienteServicio } from './lib/supabase-servicio.mjs'

type FilaTema = {
  id: number
  slug: string
  bloque_id: string | null
  numero: number
  titulo: string
  titulo_oficial: string | null
  orden: number
  published: boolean
  storage_path: string | null
}

const args = leerArgumentos(['oposicion', 'simular', 'retirar-sobrantes'])
const simular = Boolean(args.simular)
const todas = oposicionesConCatalogo()
const elegidas = typeof args.oposicion === 'string' ? [args.oposicion] : todas
for (const o of elegidas) if (!todas.includes(o)) fallar(`No hay catálogo para "${o}". Hay: ${todas.join(', ')}`)
if (args['retirar-sobrantes'] && simular) fallar('--retirar-sobrantes no se combina con --simular (ya muestra la lista antes de pedir confirmación).')

const { cliente, tipoClave } = clienteServicio()
console.log(`Clave de servidor: ${tipoClave === 'secreta' ? 'secreta (sb_secret_…)' : 'service_role (JWT)'}`)
if (simular) console.log('SIMULACIÓN: se lee la base de datos, pero no se escribe nada.')

function comprobar<T>(r: { data: T; error: { message: string; code?: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.code ?? ''} ${r.error.message}`)
  return r.data
}

const resumen: string[] = []

async function cargar(cat: Catalogo) {
  const o = cat.oposicion
  console.log(`\n=== ${o.slug}: ${o.nombre}`)

  // 1. Oposición
  const datosOposicion = {
    slug: o.slug, nombre: o.nombre, organismo: o.organismo ?? null,
    descripcion: o.descripcion ?? null, orden: o.orden, estado: o.estado,
  }
  let opo = comprobar(
    await cliente.from('oposiciones').select('id, slug, nombre, organismo, descripcion, orden, estado').eq('slug', o.slug).maybeSingle(),
    'leer oposición',
  ) as (typeof datosOposicion & { id: string }) | null
  if (!opo) {
    console.log(`  + oposición nueva (${o.estado})`)
    if (simular) opo = { id: '(nueva)', ...datosOposicion }
    else opo = comprobar(await cliente.from('oposiciones').insert(datosOposicion).select('*').single(), 'crear oposición')
  } else {
    const cambia = (Object.keys(datosOposicion) as (keyof typeof datosOposicion)[]).filter((k) => opo![k] !== datosOposicion[k])
    if (cambia.length) {
      console.log(`  ~ oposición: cambia ${cambia.join(', ')}`)
      if (!simular) comprobar(await cliente.from('oposiciones').update(datosOposicion).eq('id', opo.id).select('id'), 'actualizar oposición')
    }
  }
  const oposicionId = opo!.id

  // 2. Bloques
  const bloquesBD = (oposicionId === '(nueva)' ? [] : comprobar(
    await cliente.from('bloques').select('id, slug, titulo, descripcion, orden').eq('oposicion_id', oposicionId),
    'leer bloques',
  )) as { id: string; slug: string; titulo: string; descripcion: string | null; orden: number }[]
  const idBloque = new Map<string, string>()
  for (const b of cat.bloques) {
    const datos = { titulo: b.titulo, descripcion: b.descripcion ?? null, orden: b.orden }
    const fila = bloquesBD.find((x) => x.slug === b.slug)
    if (!fila) {
      console.log(`  + bloque ${b.slug}`)
      if (simular) idBloque.set(b.slug, `(nuevo ${b.slug})`)
      else {
        const nuevo = comprobar(
          await cliente.from('bloques').insert({ oposicion_id: oposicionId, slug: b.slug, ...datos }).select('id').single(),
          `crear bloque ${b.slug}`,
        ) as { id: string }
        idBloque.set(b.slug, nuevo.id)
      }
    } else {
      idBloque.set(b.slug, fila.id)
      if (fila.titulo !== datos.titulo || fila.descripcion !== datos.descripcion || fila.orden !== datos.orden) {
        console.log(`  ~ bloque ${b.slug}`)
        if (!simular) comprobar(await cliente.from('bloques').update(datos).eq('id', fila.id).select('id'), `actualizar bloque ${b.slug}`)
      }
    }
  }
  const extraBloques = bloquesBD.filter((x) => !cat.bloques.some((b) => b.slug === x.slug))
  if (extraBloques.length) console.log(`  ! bloques en la base de datos que no están en el catálogo (no se tocan): ${extraBloques.map((b) => b.slug).join(', ')}`)

  // 3. Temas
  const temasBD = (oposicionId === '(nueva)' ? [] : comprobar(
    await cliente.from('temas')
      .select('id, slug, bloque_id, numero, titulo, titulo_oficial, orden, published, storage_path')
      .eq('oposicion_id', oposicionId),
    'leer temas',
  )) as FilaTema[]
  const usadas = new Set<number>()
  let nuevos = 0, actualizados = 0, iguales = 0, adoptados = 0

  for (const b of cat.bloques) {
    const bloqueId = idBloque.get(b.slug)!
    for (const t of b.temas) {
      const libre = (f: FilaTema) => !usadas.has(f.id)
      let fila = temasBD.find((f) => libre(f) && f.bloque_id === bloqueId && f.numero === t.numero)
        ?? temasBD.find((f) => libre(f) && f.slug === t.slug)
      if (!fila && t.slug_anterior) {
        fila = temasBD.find((f) => libre(f) && f.bloque_id === null && f.slug === t.slug_anterior)
        if (fila) {
          adoptados++
          console.log(`  ⇐ ${t.slug} adopta la fila antigua ${fila.slug} (id ${fila.id})`)
        }
      }
      const datos = {
        bloque_id: bloqueId, numero: t.numero, slug: t.slug, titulo: t.titulo,
        titulo_oficial: t.titulo_oficial, orden: ordenDe(b, t),
      }
      if (!fila) {
        nuevos++
        console.log(`  + ${t.slug}`)
        if (!simular) {
          comprobar(
            await cliente.from('temas').insert({ oposicion_id: oposicionId, ...datos, published: false, preview_for_free: false }).select('id'),
            `crear ${t.slug}`,
          )
        }
        continue
      }
      usadas.add(fila.id)
      const cambia = (Object.keys(datos) as (keyof typeof datos)[]).filter((k) => fila![k] !== datos[k])
      if (!cambia.length) { iguales++; continue }
      actualizados++
      console.log(`  ~ ${t.slug} (id ${fila.id}): ${cambia.join(', ')}`)
      if (!simular) {
        const r = await cliente.from('temas').update(datos).eq('id', fila.id).select('id')
        if (r.error?.code === '23505') {
          throw new Error(`${t.slug}: choca con otra fila (mismo slug o mismo bloque y número). Revísalo a mano. ${r.error.message}`)
        }
        comprobar(r, `actualizar ${t.slug}`)
      }
    }
  }

  // 4. Sobrantes
  const sobrantes = temasBD.filter((f) => !usadas.has(f.id))
  console.log(`  Temas: ${nuevos} nuevos, ${actualizados} actualizados (${adoptados} adoptados del temario antiguo), ${iguales} sin cambios.`)
  if (sobrantes.length) {
    console.log(`  Sobrantes (en la base de datos pero no en el catálogo): ${sobrantes.length}`)
    for (const f of sobrantes) {
      console.log(`    - id ${f.id} ${f.slug} — ${f.titulo}${f.published ? ' [publicado]' : ''}${f.storage_path ? ` [${f.storage_path}]` : ''}`)
    }
    const visibles = sobrantes.filter((f) => f.published || f.bloque_id !== null)
    if (visibles.length) {
      console.log(`  Se ocultan ${visibles.length} (published = false y sin bloque): la web no las mostrará. No se borra nada.`)
      if (!simular) {
        comprobar(
          await cliente.from('temas').update({ published: false, bloque_id: null }).in('id', visibles.map((f) => f.id)).select('id'),
          'ocultar sobrantes',
        )
      }
    }
    if (args['retirar-sobrantes']) await retirar(sobrantes)
    else console.log('  Para borrarlas: --retirar-sobrantes (muestra lo que arrastraría y pide confirmación).')
  }
  resumen.push(`${o.slug}: ${cat.bloques.reduce((n, b) => n + b.temas.length, 0)} temas en el catálogo, ${nuevos} nuevos, ${actualizados} actualizados, ${sobrantes.length} sobrantes`)
}

async function retirar(sobrantes: FilaTema[]) {
  const ids = sobrantes.map((f) => f.id)
  console.log('\n  RETIRAR SOBRANTES. Al borrar un tema se borran en cascada sus datos de estudio:')
  const cuentas: Record<string, Map<number, number>> = {}
  for (const tabla of ['annotations', 'summaries', 'drawings', 'progress']) {
    const filas = comprobar(await cliente.from(tabla).select('tema_id').in('tema_id', ids), `contar ${tabla}`) as { tema_id: number }[]
    const m = new Map<number, number>()
    for (const f of filas) m.set(f.tema_id, (m.get(f.tema_id) ?? 0) + 1)
    cuentas[tabla] = m
  }
  // test_intentos existe desde la 0009 y las tablas de personalización desde
  // la 0010: si aún no están aplicadas, no hay nada que contar.
  for (const tabla of ['test_intentos', 'insertos', 'ediciones_truco', 'repaso_apartados', 'plan_estudio']) {
    const r = await cliente.from(tabla).select('tema_id').in('tema_id', ids)
    const m = new Map<number, number>()
    for (const f of (r.error ? [] : r.data ?? []) as { tema_id: number }[]) m.set(f.tema_id, (m.get(f.tema_id) ?? 0) + 1)
    cuentas[tabla] = m
  }
  // Imágenes de los añadidos: la cascada borra las filas, no los ficheros.
  const conImagen = await cliente.from('insertos').select('imagen_path').in('tema_id', ids).not('imagen_path', 'is', null)
  const imagenes = (conImagen.error ? [] : conImagen.data ?? []).map((f) => (f as { imagen_path: string }).imagen_path)
  const conTest = await cliente.from('temas').select('tests_storage_path').in('id', ids).not('tests_storage_path', 'is', null)
  const objetosTest = (conTest.error ? [] : conTest.data ?? []).map((f) => (f as { tests_storage_path: string }).tests_storage_path)
  let total = 0
  for (const f of sobrantes) {
    const n = (t: string) => cuentas[t].get(f.id) ?? 0
    total += Object.keys(cuentas).reduce((s, t) => s + n(t), 0)
    console.log(
      `    - id ${f.id} ${f.slug}: ${n('annotations')} notas/subrayados, ${n('summaries')} resúmenes, ${n('drawings')} dibujos, ` +
        `${n('progress')} progresos, ${n('test_intentos')} tests hechos, ${n('insertos')} añadidos, ` +
        `${n('ediciones_truco')} mnemotecnias editadas, ${n('repaso_apartados')} apartados del taller, ${n('plan_estudio')} en el planificador`,
    )
  }
  console.log(`  En total: ${sobrantes.length} temas y ${total} filas de datos de estudio.`)
  const conObjeto = sobrantes.filter((f) => f.storage_path)
  const objetos = [...conObjeto.map((f) => f.storage_path!), ...objetosTest]
  if (objetos.length) console.log(`  También se borrarán ${objetos.length} objetos del almacén (temas y tests).`)
  if (imagenes.length) console.log(`  Y ${imagenes.length} imágenes de los añadidos de las usuarias (${BUCKET_PERSONAL}).`)

  if (!process.stdin.isTTY) fallar('  Hace falta confirmarlo en una terminal interactiva. No se ha borrado nada.')
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const respuesta = (await rl.question('  Escribe BORRAR para confirmarlo (cualquier otra cosa cancela): ')).trim()
  rl.close()
  if (respuesta !== 'BORRAR') {
    console.log('  Cancelado. No se ha borrado nada.')
    return
  }
  comprobar(await cliente.from('temas').delete().in('id', ids).select('id'), 'borrar sobrantes')
  if (objetos.length) {
    const r = await cliente.storage.from(BUCKET).remove(objetos)
    if (r.error) console.log(`  Aviso: no se pudieron borrar los objetos del almacén: ${r.error.message}`)
  }
  for (let i = 0; i < imagenes.length; i += 500) {
    const r = await cliente.storage.from(BUCKET_PERSONAL).remove(imagenes.slice(i, i + 500))
    if (r.error) console.log(`  Aviso: no se pudieron borrar imágenes de los añadidos: ${r.error.message}`)
  }
  console.log(`  Borrados ${ids.length} temas.`)
}

try {
  for (const o of elegidas) await cargar(leerCatalogo(o))
  console.log(`\nRESUMEN${simular ? ' (simulación)' : ''}\n  ${resumen.join('\n  ')}`)
} catch (e) {
  fallar('\nError al cargar el catálogo.', e)
}
