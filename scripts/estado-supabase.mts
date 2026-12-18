// Estado de la base de datos de Supabase. SOLO LEE.
//
//   node --env-file=.env.local scripts/estado-supabase.mts [--json]
//
// Necesita SUPABASE_DB_URL. Muestra qué migraciones están aplicadas (mirando
// los objetos reales y el registro de la CLI), las tablas y sus filas, RLS,
// políticas, privilegios de anon/authenticated, los buckets temas-privados,
// material-personal y recursos-privados y los usuarios con el correo
// enmascarado. No falla si faltan tablas o esquemas.
// Conoce las migraciones 0001 a 0011 (0009: tests aparte y test_intentos;
// 0010: insertos, ediciones_truco, repaso_apartados, plan_estudio y el bucket
// material-personal; 0011: el bucket recursos-privados).

import { exigirEntorno, exigirUrlBaseDeDatos, fallar, leerArgumentos } from './lib/entorno.mjs'
import { DETECCION, leerEstado, migracionesLocales, resumenMigraciones } from './lib/estado-bd.mjs'

type Estado = Awaited<ReturnType<typeof leerEstado>>

function imprimir(estado: Estado) {
  console.log(`Postgres ${estado.servidor}\n`)

  console.log('MIGRACIONES (aplicada = sus objetos existen; registro = tabla de la CLI)')
  if (estado.registro_cli === null) console.log('  (no existe supabase_migrations.schema_migrations: la CLI nunca registró nada)')
  for (const m of resumenMigraciones(estado)) {
    const ap = m.aplicada === null ? '¿?' : m.aplicada ? 'sí' : 'NO'
    const reg = m.registrada ? 'sí' : 'no'
    const desc = DETECCION[m.version]?.descripcion ?? 'sin comprobación conocida'
    console.log(`  ${m.version}_${m.nombre.padEnd(28)} aplicada: ${ap.padEnd(3)} registro: ${reg.padEnd(3)} (${desc})`)
  }
  const extra = (estado.registro_cli ?? []).filter((v) => !migracionesLocales().some((m) => m.version === v))
  if (extra.length) console.log(`  En el registro pero no en el repositorio: ${extra.join(', ')}`)
  if (!estado.trigger_alta_usuario) console.log('  Aviso: no existe el trigger on_auth_user_created (alta automática de perfiles).')

  console.log('\nTABLAS (filas)')
  for (const [t, n] of Object.entries(estado.tablas)) {
    const rls = estado.rls[t] === undefined ? '' : estado.rls[t] ? '  RLS sí' : '  RLS NO'
    console.log(`  ${t.padEnd(40)} ${n === null ? 'no existe' : String(n).padStart(6)}${rls}`)
  }

  const otras = Object.keys(estado.rls).filter((t) => !(t in estado.tablas))
  for (const t of otras) console.log(`  ${t.padEnd(40)}  (otra tabla)${estado.rls[t] ? '  RLS sí' : '  RLS NO'}`)
  const sinRls = Object.entries(estado.rls).filter(([t, v]) => !v && t.startsWith('public.')).map(([t]) => t)
  if (sinRls.length) console.log(`  ¡PELIGRO! Tablas de public sin RLS: ${sinRls.join(', ')}`)
  if (estado.tablas['public.stripe_events'] !== null) {
    console.log('  Nota: existe stripe_events, de la 0003 de Stripe (rama fase-3-stripe) aplicada a mano.')
  }

  console.log('\nPOLÍTICAS (public y storage)')
  if (!estado.politicas.length) console.log('  (ninguna)')
  for (const p of estado.politicas) {
    console.log(`  ${p.tabla.padEnd(22)} ${p.nombre.padEnd(40)} ${p.tipo.toLowerCase().padEnd(11)} ${p.orden.padEnd(6)} ${p.roles}`)
  }

  console.log('\nPRIVILEGIOS de anon y authenticated en public')
  for (const g of estado.privilegios) console.log(`  ${g.tabla.padEnd(14)} ${g.rol.padEnd(14)} ${g.p}`)

  console.log('\nALMACÉN')
  if (estado.bucket === null) console.log('  No existe el esquema storage.')
  else {
    const tp = estado.bucket.find((b) => b.startsWith('temas-privados '))
    console.log(`  Buckets: ${estado.bucket.length ? estado.bucket.join(' | ') : '(ninguno)'}`)
    console.log(`  temas-privados: ${tp ? `existe, ${estado.objetos_temas_privados ?? 0} objetos (${estado.objetos_tests ?? 0} de tests)` : 'NO EXISTE'}`)
    if (tp?.includes('PÚBLICO')) console.log('  ¡PELIGRO! El bucket temas-privados es público.')
    const mp = estado.bucket.find((b) => b.startsWith('material-personal '))
    console.log(`  material-personal: ${mp ? `existe, ${estado.objetos_material_personal ?? 0} imágenes de las usuarias` : 'no existe (0010)'}`)
    if (mp?.includes('PÚBLICO')) console.log('  ¡PELIGRO! El bucket material-personal es público.')
    const rp = estado.bucket.find((b) => b.startsWith('recursos-privados '))
    console.log(`  recursos-privados: ${rp ? `existe, ${estado.objetos_recursos_privados ?? 0} objetos (imágenes de la web)` : 'no existe (0011)'}`)
    if (rp?.includes('PÚBLICO')) console.log('  ¡PELIGRO! El bucket recursos-privados es público.')
  }

  console.log('\nUSUARIOS')
  if (estado.usuarios === null) console.log('  No existe auth.users.')
  else {
    console.log(`  ${estado.tablas['auth.users'] ?? estado.usuarios.length} en total`)
    for (const u of estado.usuarios) console.log(`  - ${u}`)
  }
}

const args = leerArgumentos(['json'])
const { SUPABASE_DB_URL } = exigirEntorno(['SUPABASE_DB_URL'])
exigirUrlBaseDeDatos(SUPABASE_DB_URL)
try {
  const estado = await leerEstado(SUPABASE_DB_URL)
  if (args.json) console.log(JSON.stringify(estado, null, 2))
  else imprimir(estado)
} catch (e) {
  fallar('No se pudo leer el estado de la base de datos.', e)
}
