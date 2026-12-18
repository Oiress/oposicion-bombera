// Aplica las migraciones que faltan, en orden. POR DEFECTO SOLO SIMULA.
//
//   node --env-file=.env.local scripts/aplicar-migraciones.mts             (simula)
//   node --env-file=.env.local scripts/aplicar-migraciones.mts --aplicar   (aplica)
//   … --aplicar --sin-copia   (aplica aunque no haya copia de seguridad de hoy)
//
// Conoce 0001 a 0011 (ver DETECCION en scripts/lib/estado-bd.mjs). Si
// aplica la 0009 o la 0010, después hay que volver a subir los temas con
// subir-temas (0009: tests aparte; 0010: clave de cada <Truco>). Si aplica la
// 0011, después hay que subir las imágenes privadas con subir-recursos.
//
// Decide qué falta mirando los OBJETOS reales (tablas, columnas, políticas,
// restricciones), no solo el registro de la CLI: en producción 0001 y 0002 (y
// la 0003 de Stripe) se aplicaron a mano desde el editor SQL, sin registro.
//
// Con --aplicar:
//   1. Exige una copia de seguridad de hoy (scripts/copia-supabase.mts).
//   2. Marca como aplicadas en el registro de la CLI las migraciones cuyos
//      objetos ya existen (supabase migration repair --status applied).
//   3. Aplica el resto con supabase db push --include-all (en orden).
//   4. Vuelve a leer el estado y comprueba que todo está aplicado.

import fs from 'node:fs'
import path from 'node:path'
import { ejecutarCli, mensajeDeError } from './lib/cli-supabase.mjs'
import { carpetaPrivada, exigirEntorno, exigirUrlBaseDeDatos, fallar, leerArgumentos } from './lib/entorno.mjs'
import { leerEstado, resumenMigraciones } from './lib/estado-bd.mjs'

const args = leerArgumentos(['aplicar', 'sin-copia'])
const { SUPABASE_DB_URL } = exigirEntorno(['SUPABASE_DB_URL'])
exigirUrlBaseDeDatos(SUPABASE_DB_URL)

// Copia de hoy: una carpeta copias/<AAAA-MM-DD_HHMM>/ de copia-supabase con
// manifiesto completo, o un volcado copias/supabase_<AAAA-MM-DD>…_esquema.sql.
function copiaDeHoy(): string | null {
  const dir = path.join(carpetaPrivada(), 'copias')
  if (!fs.existsSync(dir)) return null
  const hoy = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const fecha = `${hoy.getFullYear()}-${p(hoy.getMonth() + 1)}-${p(hoy.getDate())}`
  const validas = fs.readdirSync(dir).filter((x) => {
    if (x.startsWith(`supabase_${fecha}`) && x.endsWith('_esquema.sql')) return fs.statSync(path.join(dir, x)).size > 0
    if (!x.startsWith(`${fecha}_`)) return false
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, x, 'manifiesto.json'), 'utf8'))
      return m.completa === true
    } catch {
      return false
    }
  })
  const f = validas.sort().pop()
  return f ? path.join(dir, f) : null
}

async function main() {
  console.log('Leyendo el estado (solo lectura)…')
  const estado = await leerEstado(SUPABASE_DB_URL)
  const migs = resumenMigraciones(estado)

  console.log('\nMIGRACIÓN                              OBJETOS     REGISTRO CLI')
  for (const m of migs) {
    const obj = m.aplicada === null ? '¿?' : m.aplicada ? 'aplicada' : 'falta'
    console.log(`  ${(m.version + '_' + m.nombre).padEnd(36)} ${obj.padEnd(11)} ${m.registrada ? 'sí' : 'no'}`)
  }
  if (estado.tablas['public.stripe_events'] !== null && estado.tablas['public.stripe_events'] !== undefined) {
    console.log(
      '\n  Detectada la 0003 de Stripe (rama fase-3-stripe) aplicada a mano: existe public.stripe_events.' +
        '\n  No se registra: su fichero no está en este repositorio y la CLI exige que cada versión registrada exista en local.' +
        '\n  0004 y 0008 cierran sus columnas y su tabla a anon y authenticated.',
    )
  }

  // Coherencia: registrada pero sin objetos = alguien deshizo algo a mano.
  const raras = migs.filter((m) => m.registrada && m.aplicada === false)
  if (raras.length) {
    fallar(
      `\nEl registro de la CLI dice que ${raras.map((m) => m.version).join(', ')} están aplicadas, pero sus objetos no existen.` +
        '\nRevísalo a mano antes de seguir (supabase migration repair --status reverted …).',
    )
  }
  const porRegistrar = migs.filter((m) => m.aplicada && !m.registrada)
  const pendientes = migs.filter((m) => !m.aplicada && !m.registrada)

  // 0001 y 0002 no son idempotentes: si faltan, tienen que faltar enteras.
  const existe = (t: string) => estado.tablas[t] !== null && estado.tablas[t] !== undefined
  const tablasDe: Record<string, string[]> = {
    '0001': ['public.profiles', 'public.temas'],
    '0002': ['public.annotations', 'public.summaries', 'public.drawings', 'public.progress'],
  }
  for (const [v, tablas] of Object.entries(tablasDe)) {
    if (pendientes.some((m) => m.version === v) && tablas.some(existe)) {
      fallar(`\n${v} parece aplicada a medias (existen algunas de sus tablas). Revísalo a mano: no es idempotente.`)
    }
  }
  if (!estado.trigger_alta_usuario && !pendientes.some((m) => m.version === '0001')) {
    console.log('\n  Aviso: falta el trigger on_auth_user_created (0001). configurar-cuenta-unica crea el perfil igualmente.')
  }

  console.log('\nPLAN')
  if (!porRegistrar.length && !pendientes.length) {
    console.log('  Nada que hacer: todas las migraciones del repositorio están aplicadas y registradas.')
    return
  }
  if (porRegistrar.length) {
    console.log(`  1. Registrar como ya aplicadas (sin ejecutarlas): ${porRegistrar.map((m) => m.version).join(', ')}`)
  }
  if (pendientes.length) {
    console.log(`  ${porRegistrar.length ? 2 : 1}. Ejecutar, en este orden: ${pendientes.map((m) => `${m.version}_${m.nombre}`).join(', ')}`)
  }

  if (!args.aplicar) {
    console.log('\nSIMULACIÓN: no se ha cambiado nada. Para aplicarlo: añade --aplicar (antes, haz una copia con copia-supabase).')
    return
  }

  const copia = copiaDeHoy()
  if (!copia && !args['sin-copia']) {
    fallar(
      '\nNo hay copia de seguridad de hoy en ' + path.join(carpetaPrivada(), 'copias') +
        '.\nHaz una con: node --env-file=.env.local scripts/copia-supabase.mts' +
        '\n(o repite con --sin-copia si ya tienes otra copia, por ejemplo la del panel de Supabase).',
    )
  }
  if (copia) console.log(`\nCopia de seguridad de hoy: ${path.basename(copia)}`)

  if (porRegistrar.length) {
    console.log('\nRegistrando las ya aplicadas…')
    const r = await ejecutarCli([
      'migration', 'repair', ...porRegistrar.map((m) => m.version), '--status', 'applied',
      `--remote=${SUPABASE_DB_URL}`, '--yes', '--output-format', 'json',
    ])
    if (r.codigo !== 0) fallar('No se pudo actualizar el registro de migraciones.', mensajeDeError(r))
  }
  if (pendientes.length) {
    console.log('\nAplicando con supabase db push --include-all…')
    const r = await ejecutarCli(
      ['db', 'push', '--include-all', `--remote=${SUPABASE_DB_URL}`, '--yes', '--output-format', 'json'],
      { mostrar: true },
    )
    if (r.codigo !== 0) fallar('\nFalló al aplicar las migraciones. Revisa el estado con estado-supabase.', mensajeDeError(r))
  }

  console.log('\nComprobando…')
  const despues = resumenMigraciones(await leerEstado(SUPABASE_DB_URL))
  const mal = despues.filter((m) => !m.aplicada || !m.registrada)
  if (mal.length) fallar(`Quedan sin aplicar o sin registrar: ${mal.map((m) => m.version).join(', ')}`)
  console.log('Hecho: todas las migraciones del repositorio están aplicadas y registradas.')
  const con0009 = pendientes.some((m) => m.version === '0009')
  const con0010 = pendientes.some((m) => m.version === '0010')
  if (con0009 || con0010) {
    const motivos = [
      con0009 ? 'separar los tests y rellenar tests_storage_path y num_preguntas' : null,
      con0010 ? 'poner a cada <Truco> su clave (para editar las mnemotecnias)' : null,
    ].filter(Boolean).join(' y ')
    console.log(`Siguiente paso: publica la web y vuelve a subir los temas (scripts/subir-temas.mts) para ${motivos}.`)
  }
  if (pendientes.some((m) => m.version === '0011')) {
    console.log('Siguiente paso: sube las imágenes privadas de la web (scripts/subir-recursos.mts).')
  }
}

main().catch((e) => fallar('Error inesperado.', e))
