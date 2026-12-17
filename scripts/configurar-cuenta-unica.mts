// Deja la cuenta única (la de CUENTA_UNICA_EMAIL) con perfil 'premium'.
//
//   node --env-file=.env.local scripts/configurar-cuenta-unica.mts [--simular]
//
// Necesita NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (sb_secret_… o
// service_role) y CUENTA_UNICA_EMAIL.
//
// - La cuenta se crea a mano en Supabase > Authentication > Users > Add user
//   (con "Auto Confirm User"). Este script no crea usuarios ni contraseñas.
// - Si su fila de profiles no existe (la cuenta se creó antes de 0001 o sin
//   el trigger on_auth_user_created), la crea ya con role 'premium'; si
//   existe, la pone en 'premium'.
// - Dice cuántas cuentas más hay, con el correo enmascarado y su rol. No borra
//   ni cambia ninguna otra.
// - Nunca imprime correos completos ni claves.

import { enmascararCorreo, exigirEntorno, fallar, leerArgumentos } from './lib/entorno.mjs'
import { clienteServicio } from './lib/supabase-servicio.mjs'

const args = leerArgumentos(['simular'])
const { CUENTA_UNICA_EMAIL } = exigirEntorno(['CUENTA_UNICA_EMAIL'])
const correo = CUENTA_UNICA_EMAIL.toLowerCase()
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) fallar('CUENTA_UNICA_EMAIL no parece un correo.')
const { cliente, tipoClave } = clienteServicio()
console.log(`Clave de servidor: ${tipoClave === 'secreta' ? 'secreta (sb_secret_…)' : 'service_role (JWT)'}`)
if (args.simular) console.log('SIMULACIÓN: no se escribe nada.')

type Usuario = { id: string, email?: string | null, is_anonymous?: boolean }

async function todosLosUsuarios(): Promise<Usuario[]> {
  const usuarios: Usuario[] = []
  for (let page = 1; page < 100; page++) {
    const { data, error } = await cliente.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) fallar('No se pudieron leer los usuarios de Supabase Auth.', error.message)
    usuarios.push(...data.users)
    if (data.users.length < 1000) break
  }
  return usuarios
}

const usuarios = await todosLosUsuarios()
const cuenta = usuarios.find((u) => (u.email ?? '').toLowerCase() === correo)
if (!cuenta) {
  fallar(
    `No existe ningún usuario con el correo ${enmascararCorreo(correo)} (hay ${usuarios.length} en total).\n` +
      'Créalo en Supabase > Authentication > Users > Add user > Create new user, con "Auto Confirm User",\n' +
      'y vuelve a ejecutar este script.',
  )
}

const perfiles = await cliente.from('profiles').select('id, role').in('id', usuarios.map((u) => u.id))
if (perfiles.error) fallar('No se pudo leer public.profiles (¿están aplicadas las migraciones?).', perfiles.error.message)
const rolDe = new Map(((perfiles.data ?? []) as { id: string, role: string }[]).map((p) => [p.id, p.role]))

const antes = rolDe.get(cuenta.id)
console.log(`\nCuenta única: ${enmascararCorreo(cuenta.email)} — perfil ${antes ? `'${antes}'` : 'NO EXISTE'}`)
if (antes === 'premium') {
  console.log('  Ya es premium: nada que cambiar.')
} else if (args.simular) {
  console.log(`  Se ${antes ? 'actualizaría' : 'crearía'} el perfil con role 'premium'.`)
} else {
  const r = await cliente.from('profiles').upsert({ id: cuenta.id, role: 'premium' }, { onConflict: 'id' }).select('id, role').single()
  if (r.error) fallar('No se pudo guardar el perfil.', r.error.message)
  console.log(`  Perfil ${antes ? 'actualizado' : 'creado'}: role '${(r.data as { role: string }).role}'.`)
}

const otras = usuarios.filter((u) => u.id !== cuenta.id)
console.log(`\nOtras cuentas: ${otras.length}${otras.length ? ' (no se tocan)' : ''}`)
for (const u of otras) {
  const rol = rolDe.get(u.id) ?? 'sin perfil'
  console.log(`  - ${u.is_anonymous ? '(anónima)' : enmascararCorreo(u.email)} · ${rol}${rol === 'premium' ? '  ← también es premium: revísalo' : ''}`)
}
if (otras.length) {
  console.log('\nSi no deberían existir, bórralas a mano en Supabase > Authentication > Users.')
}
console.log('\nRecuerda: Authentication > Sign In / Providers: desactiva "Allow new users to sign up" y los inicios de sesión anónimos.')
