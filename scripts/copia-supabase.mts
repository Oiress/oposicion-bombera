// Copia de seguridad de los DATOS de Supabase, sin Docker.
//
//   node --env-file=.env.local scripts/copia-supabase.mts
//
// Necesita NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (sb_secret_… o
// service_role). SUPABASE_DB_URL es opcional: si está, se usa para descubrir
// todas las tablas de public y, si pg_dump está en el PATH, para añadir un
// volcado SQL (esquema y datos).
//
// Deja en <carpeta privada>/copias/<AAAA-MM-DD_HHMM>/ (la carpeta privada es, por
// defecto, ../temas-web-privado junto al repositorio; ver TEMAS_WEB_PRIVADO_DIR):
//   tablas/<tabla>.json      todas las filas de cada tabla de public
//   auth-usuarios.json       id, correo, fechas y proveedor de cada cuenta
//                            (sin hashes de contraseña, tokens ni metadatos)
//   storage/<bucket>/…       el contenido de cada objeto de cada bucket
//   storage-objetos.json     la lista de buckets y objetos con su metadata
//   pg_dump-esquema.sql y pg_dump-datos.sql   solo si hay pg_dump
//   manifiesto.json          qué se copió, cuántas filas y si quedó completa
//
// NO cubre (sin pg_dump): el esquema, las políticas, las funciones, los
// triggers, la configuración de Auth ni las contraseñas. El esquema se
// reconstruye con supabase/migrations; las cuentas se recrean a mano.
// La copia contiene correos y datos de estudio: es privada, no la subas a git.

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { consultarSoloLectura } from './lib/cli-supabase.mjs'
import { carpetaPrivada, exigirEntorno, exigirUrlBaseDeDatos, fallar, leerArgumentos, marcaDeTiempo, ocultar, registrarSecreto } from './lib/entorno.mjs'
import { TABLAS } from './lib/estado-bd.mjs'
import { clienteServicio } from './lib/supabase-servicio.mjs'

leerArgumentos([])
exigirEntorno(['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
const dbUrl = process.env.SUPABASE_DB_URL?.trim() || null
if (dbUrl) {
  registrarSecreto(dbUrl)
  try {
    const u = new URL(dbUrl)
    if (u.password) registrarSecreto(decodeURIComponent(u.password))
  } catch { /* lo valida exigirUrlBaseDeDatos */ }
  exigirUrlBaseDeDatos(dbUrl)
}
const { cliente, tipoClave } = clienteServicio()

const destino = path.join(carpetaPrivada(), 'copias', marcaDeTiempo())
if (fs.existsSync(destino)) fallar(`Ya existe ${destino}. Espera un minuto y repite.`)
fs.mkdirSync(path.join(destino, 'tablas'), { recursive: true })
console.log(`Copia en ${destino}`)

const avisos: string[] = []
const escribir = (rel: string, datos: unknown) => {
  const f = path.join(destino, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, JSON.stringify(datos, null, 2))
}

// ── 1. Tablas de public ──────────────────────────────────────────────────────
let tablas = TABLAS.filter((t) => t.startsWith('public.')).map((t) => t.slice('public.'.length))
if (dbUrl) {
  try {
    const filas = await consultarSoloLectura(dbUrl,
      `select coalesce(jsonb_agg(tablename::text order by tablename), '[]'::jsonb) as tablas from pg_tables where schemaname = 'public'`)
    const reales = (filas[0]?.tablas ?? []) as string[]
    tablas = [...new Set([...reales, ...tablas])]
  } catch (e) {
    avisos.push('No se pudo listar las tablas con SUPABASE_DB_URL; se copian las conocidas.')
    console.warn(`  Aviso: no se pudieron listar las tablas (${ocultar(String(e instanceof Error ? e.message : e))}).`)
  }
} else {
  avisos.push('Sin SUPABASE_DB_URL: solo se copian las tablas conocidas de public.')
}

const filasPorTabla: Record<string, number | 'no existe' | 'error'> = {}
const LOTE = 1000
console.log('\nTablas de public:')
for (const tabla of tablas.sort()) {
  const filas: unknown[] = []
  let estado: number | 'no existe' | 'error' = 0
  for (let desde = 0; ; desde += LOTE) {
    const r = await cliente.from(tabla).select('*').range(desde, desde + LOTE - 1)
    if (r.error) {
      const noExiste = r.error.code === 'PGRST205' || r.error.code === '42P01'
      estado = noExiste ? 'no existe' : 'error'
      if (!noExiste) avisos.push(`Tabla ${tabla}: ${ocultar(r.error.message)}`)
      break
    }
    filas.push(...(r.data ?? []))
    if ((r.data ?? []).length < LOTE) break
  }
  if (typeof estado === 'number') {
    estado = filas.length
    escribir(`tablas/${tabla}.json`, filas)
  }
  filasPorTabla[tabla] = estado
  console.log(`  ${tabla.padEnd(16)} ${estado}`)
}

// ── 2. Cuentas de Auth (sin datos sensibles) ─────────────────────────────────
type Usuario = {
  id: string, email?: string | null, phone?: string | null, created_at?: string, last_sign_in_at?: string | null,
  email_confirmed_at?: string | null, is_anonymous?: boolean, role?: string, app_metadata?: { provider?: string, providers?: string[] },
}
const usuarios: Usuario[] = []
let usuariosOk = true
for (let page = 1; page < 100; page++) {
  const { data, error } = await cliente.auth.admin.listUsers({ page, perPage: 1000 })
  if (error) {
    usuariosOk = false
    avisos.push(`No se pudieron leer las cuentas de Auth: ${ocultar(error.message)}`)
    break
  }
  usuarios.push(...(data.users as Usuario[]))
  if (data.users.length < 1000) break
}
escribir('auth-usuarios.json', usuarios.map((u) => ({
  id: u.id,
  email: u.email ?? null,
  phone: u.phone || null,
  role: u.role ?? null,
  is_anonymous: u.is_anonymous ?? false,
  proveedores: u.app_metadata?.providers ?? (u.app_metadata?.provider ? [u.app_metadata.provider] : []),
  created_at: u.created_at ?? null,
  email_confirmed_at: u.email_confirmed_at ?? null,
  last_sign_in_at: u.last_sign_in_at ?? null,
})))
console.log(`\nCuentas de Auth: ${usuariosOk ? usuarios.length : 'error'} (sin contraseñas ni tokens)`)

// ── 3. Storage ───────────────────────────────────────────────────────────────
type Objeto = { bucket: string, name: string, id: string | null, updated_at?: string | null, metadata?: Record<string, unknown> | null, bytes?: number }
const objetos: Objeto[] = []
const buckets = await cliente.storage.listBuckets()
let storageOk = !buckets.error
if (buckets.error) avisos.push(`No se pudieron listar los buckets: ${ocultar(buckets.error.message)}`)

async function listar(bucket: string, prefijo: string): Promise<void> {
  for (let offset = 0; ; offset += LOTE) {
    const r = await cliente.storage.from(bucket).list(prefijo, { limit: LOTE, offset, sortBy: { column: 'name', order: 'asc' } })
    if (r.error) {
      storageOk = false
      avisos.push(`No se pudo listar ${bucket}/${prefijo}: ${ocultar(r.error.message)}`)
      return
    }
    for (const e of r.data ?? []) {
      const nombre = prefijo ? `${prefijo}/${e.name}` : e.name
      if (e.id === null) await listar(bucket, nombre) // carpeta
      else objetos.push({ bucket, name: nombre, id: e.id, updated_at: e.updated_at, metadata: e.metadata })
    }
    if ((r.data ?? []).length < LOTE) return
  }
}

const seguro = (rel: string) => !rel.split('/').some((p) => p === '..' || p === '' || p.includes(':') || p.includes('\\'))
console.log('\nStorage:')
for (const b of buckets.data ?? []) {
  const antes = objetos.length
  await listar(b.id, '')
  let bytes = 0
  for (const o of objetos.slice(antes)) {
    if (!seguro(o.name)) {
      storageOk = false
      avisos.push(`Objeto con nombre no copiable: ${b.id}/${o.name}`)
      continue
    }
    const d = await cliente.storage.from(b.id).download(o.name)
    if (d.error || !d.data) {
      storageOk = false
      avisos.push(`No se pudo descargar ${b.id}/${o.name}: ${ocultar(d.error?.message ?? 'sin datos')}`)
      continue
    }
    const buf = Buffer.from(await d.data.arrayBuffer())
    const f = path.join(destino, 'storage', b.id, ...o.name.split('/'))
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, buf)
    o.bytes = buf.length
    bytes += buf.length
  }
  console.log(`  ${b.id}${b.public ? ' (PÚBLICO)' : ''}: ${objetos.length - antes} objetos, ${Math.round(bytes / 1024)} KiB`)
}
escribir('storage-objetos.json', {
  buckets: (buckets.data ?? []).map((b) => ({ id: b.id, public: b.public, file_size_limit: b.file_size_limit ?? null, allowed_mime_types: b.allowed_mime_types ?? null })),
  objetos,
})

// ── 4. pg_dump, si está ─────────────────────────────────────────────────────
let volcado: 'no hay pg_dump' | 'sin SUPABASE_DB_URL' | 'hecho' | 'falló' = 'no hay pg_dump'
const pgDump = spawnSync('pg_dump', ['--version'], { encoding: 'utf8' })
if (pgDump.status === 0) {
  if (!dbUrl) volcado = 'sin SUPABASE_DB_URL'
  else {
    // La contraseña va por PGPASSWORD, no en la línea de órdenes.
    const u = new URL(dbUrl)
    const password = decodeURIComponent(u.password)
    u.password = ''
    const base = ['--no-owner', '--no-privileges', '--dbname', u.toString()]
    const env = { ...process.env, PGPASSWORD: password }
    const esquema = spawnSync('pg_dump', [...base, '--schema-only', '--schema=public', '--schema=storage',
      '--file', path.join(destino, 'pg_dump-esquema.sql')], { encoding: 'utf8', env })
    const datos = spawnSync('pg_dump', [...base, '--data-only', '--schema=public', '--schema=auth', '--schema=storage',
      '--schema=supabase_migrations', '--file', path.join(destino, 'pg_dump-datos.sql')], { encoding: 'utf8', env })
    volcado = esquema.status === 0 && datos.status === 0 ? 'hecho' : 'falló'
    if (volcado === 'falló') avisos.push(`pg_dump falló: ${ocultar((esquema.stderr || datos.stderr || '').trim().split('\n').pop() ?? '')}`)
  }
}
console.log(`\npg_dump: ${volcado}`)

const tablasOk = Object.values(filasPorTabla).every((v) => v !== 'error')
const completa = tablasOk && usuariosOk && storageOk
escribir('manifiesto.json', {
  formato: 1,
  fecha: new Date().toISOString(),
  proyecto: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).host,
  clave: tipoClave,
  completa,
  tablas: filasPorTabla,
  cuentas_auth: usuariosOk ? usuarios.length : null,
  objetos_storage: objetos.length,
  pg_dump: volcado,
  no_incluye: [
    'esquema, políticas, funciones y triggers (se reconstruyen con supabase/migrations)',
    'contraseñas, tokens y metadatos de las cuentas de Auth',
    'configuración del proyecto (Auth, URLs, claves)',
  ],
  avisos,
})

console.log(`\n${completa ? 'COPIA COMPLETA' : 'COPIA INCOMPLETA'} en ${destino}`)
for (const a of avisos) console.log(`  · ${a}`)
console.log('Contiene correos y datos de estudio: guárdala en privado.')
// exitCode y no process.exit(): ver scripts/lib/entorno.mjs.
if (!completa) process.exitCode = 1
