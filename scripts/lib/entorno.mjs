// @ts-check
// Utilidades comunes de los scripts de datos (scripts/*.mts).
//
// Es JavaScript (con tipos JSDoc) y no TypeScript a propósito: Node 24 ejecuta
// los .mts sin flags, pero un .mts no puede importar otro .mts sin
// allowImportingTsExtensions en tsconfig.json. Los .mts sí pueden importar
// este .mjs, y tsc lo entiende gracias a allowJs.

import path from 'node:path'
import { fileURLToPath } from 'node:url'

// ── Cómo terminan los scripts cuando algo falla ─────────────────────────────
//
// Nunca con process.exit(). En Windows, cortar el proceso mientras se cierran
// conexiones (las de fetch de supabase-js) aborta Node con
// «Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)». En su lugar,
// fallar() pone process.exitCode = 1 y lanza un error marcado que interrumpe el
// script; los manejadores de abajo lo recogen sin volver a imprimirlo, y Node
// termina solo, con código 1, cuando se han cerrado las conexiones.

const MARCA_FALLO = Symbol.for('oposicion-bombera.scripts.fallo')

/** @param {unknown} e */
function esFallo(e) {
  return typeof e === 'object' && e !== null && /** @type {Record<symbol, unknown>} */ (e)[MARCA_FALLO] === true
}

/** @param {unknown} e */
function alFallar(e) {
  process.exitCode = 1
  if (esFallo(e)) return
  console.error('Error inesperado.')
  console.error(ocultar(e instanceof Error ? (e.stack ?? e.message) : e))
}
process.on('uncaughtException', alFallar)
process.on('unhandledRejection', alFallar)

/** Raíz del repositorio. */
export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * Carpeta privada (fuera del repositorio): copias, publicar, simulacion.
 * Por defecto, `../temas-web-privado`, junto a la carpeta del repositorio. Se
 * cambia con TEMAS_WEB_PRIVADO_DIR. Desde una copia de trabajo (git worktree,
 * p. ej. .claude/worktrees/…) hay que definirla: ahí «junto al repositorio»
 * caería dentro de la copia principal. Se calcula al usarla, para que los
 * scripts que no la necesitan funcionen igual desde una copia de trabajo.
 * @returns {string}
 */
export function carpetaPrivada() {
  const desdeEntorno = process.env.TEMAS_WEB_PRIVADO_DIR?.trim()
  if (!desdeEntorno && /[\\/]\.claude[\\/]worktrees[\\/]/i.test(RAIZ + path.sep)) {
    fallar('Desde una copia de trabajo hay que definir TEMAS_WEB_PRIVADO_DIR con la ruta de la carpeta privada.')
  }
  const carpeta = path.resolve(desdeEntorno || path.join(RAIZ, '..', 'temas-web-privado'))
  if (carpeta.toLowerCase().startsWith(RAIZ.toLowerCase() + path.sep)) {
    fallar('TEMAS_WEB_PRIVADO_DIR no puede estar dentro del repositorio.')
  }
  return carpeta
}

/** Valores que nunca deben aparecer en pantalla. Se rellenan al leer el entorno. */
const secretos = new Set()

/**
 * Lee variables obligatorias de process.env (cargadas con node --env-file=.env.local).
 * Si falta alguna, explica cuál y termina sin hacer nada.
 * @template {string} K
 * @param {readonly K[]} nombres
 * @returns {Record<K, string>}
 */
export function exigirEntorno(nombres) {
  const faltan = nombres.filter((n) => !process.env[n] || !process.env[n].trim())
  if (faltan.length) {
    console.error(`Faltan variables en el entorno: ${faltan.join(', ')}.`)
    console.error('Ejecuta el script con: node --env-file=.env.local scripts/<script>.mts')
    console.error('(ver .env.example y docs/temas-privados.md)')
    terminar()
  }
  /** @type {Record<string, string>} */
  const valores = {}
  for (const n of nombres) {
    const v = /** @type {string} */ (process.env[n]).trim()
    valores[n] = v
    if (n !== 'NEXT_PUBLIC_SUPABASE_URL') registrarSecreto(v)
    if (n === 'SUPABASE_DB_URL') {
      try {
        const u = new URL(v)
        if (u.password) registrarSecreto(decodeURIComponent(u.password))
      } catch {
        // se valida en el script que la use
      }
    }
  }
  return /** @type {Record<K, string>} */ (valores)
}

/** @param {string} valor */
export function registrarSecreto(valor) {
  if (valor && valor.length >= 4) secretos.add(valor)
}

/**
 * Quita de un texto cualquier secreto conocido (claves, contraseña, URL de la base de datos).
 * @param {unknown} texto
 * @returns {string}
 */
export function ocultar(texto) {
  let s = String(texto ?? '')
  for (const v of secretos) s = s.split(v).join('***')
  s = s.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, 'postgresql://***')
  s = s.replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g, '***')
  s = s.replace(/sb_(secret|publishable)_[\w-]+/g, 'sb_$1_***')
  return s
}

/**
 * Enmascara un correo: "nombre.apellido@example.com" -> "no***@e***.com".
 * @param {string | null | undefined} correo
 */
export function enmascararCorreo(correo) {
  if (!correo) return '(sin correo)'
  const [local, dominio = ''] = String(correo).split('@')
  const punto = dominio.lastIndexOf('.')
  const nombreDominio = punto > 0 ? dominio.slice(0, punto) : dominio
  const tld = punto > 0 ? dominio.slice(punto) : ''
  return `${local.slice(0, 2)}***@${nombreDominio.slice(0, 1)}***${tld}`
}

/**
 * Tipo de una clave de Supabase, sin mostrarla.
 * - 'secreta': sb_secret_… (clave nueva de servidor)
 * - 'publicable': sb_publishable_… (clave nueva del navegador)
 * - 'service_role' / 'anon': claves antiguas (JWT), según su campo role
 * @param {string} clave
 * @returns {'secreta' | 'publicable' | 'service_role' | 'anon' | 'desconocida'}
 */
export function tipoDeClave(clave) {
  if (clave.startsWith('sb_secret_')) return 'secreta'
  if (clave.startsWith('sb_publishable_')) return 'publicable'
  const partes = clave.split('.')
  if (partes.length === 3) {
    try {
      const datos = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'))
      if (datos.role === 'service_role') return 'service_role'
      if (datos.role === 'anon') return 'anon'
    } catch {
      // no es un JWT
    }
  }
  return 'desconocida'
}

/**
 * Comprueba que la clave es de servidor (sb_secret_… o JWT service_role).
 * @param {string} clave
 */
export function exigirClaveDeServidor(clave) {
  const tipo = tipoDeClave(clave)
  if (tipo !== 'secreta' && tipo !== 'service_role') {
    console.error(
      `SUPABASE_SERVICE_ROLE_KEY no es una clave de servidor (parece de tipo "${tipo}").` +
        ' Usa la clave secreta (sb_secret_…) o la service_role antigua: Supabase > Project Settings > API Keys.',
    )
    terminar()
  }
  return tipo
}

/**
 * Comprueba la URL del proyecto (https://<ref>.supabase.co o http://localhost para pruebas).
 * @param {string} url
 */
export function exigirUrlProyecto(url) {
  let u
  try {
    u = new URL(url)
  } catch {
    console.error('NEXT_PUBLIC_SUPABASE_URL no es una URL válida.')
    terminar()
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  if (u.protocol !== 'https:' && !local) {
    console.error('NEXT_PUBLIC_SUPABASE_URL debe empezar por https://')
    terminar()
  }
  return url.replace(/\/+$/, '')
}

/**
 * Comprueba que SUPABASE_DB_URL parece una cadena de conexión de Postgres.
 * @param {string} url
 */
export function exigirUrlBaseDeDatos(url) {
  try {
    const u = new URL(url)
    if (u.protocol !== 'postgresql:' && u.protocol !== 'postgres:') throw new Error('protocolo')
    return url
  } catch {
    console.error(
      'SUPABASE_DB_URL no es una cadena de conexión válida (postgresql://usuario:contraseña@host:puerto/postgres).' +
        ' Está en Supabase > Connect > Session pooler.',
    )
    terminar()
  }
}

/**
 * Lee los argumentos "--nombre" y "--nombre=valor".
 * @param {readonly string[]} permitidos nombres sin guiones
 * @returns {Record<string, string | true>}
 */
export function leerArgumentos(permitidos) {
  /** @type {Record<string, string | true>} */
  const args = {}
  for (const a of process.argv.slice(2)) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a)
    if (!m || !permitidos.includes(m[1])) {
      console.error(`Argumento desconocido: ${a}. Admitidos: ${permitidos.map((p) => '--' + p).join(', ')}`)
      terminar()
    }
    args[m[1]] = m[2] ?? true
  }
  return args
}

/** Fecha y hora local para nombres de fichero: 2026-12-17_1830. */
export function marcaDeTiempo(fecha = new Date()) {
  /** @param {number} n */
  const p = (n) => String(n).padStart(2, '0')
  return `${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}_${p(fecha.getHours())}${p(fecha.getMinutes())}`
}

/**
 * Termina el script mostrando un error sin secretos (ver arriba: sin process.exit).
 * Si `error` ya es un fallo explicado (fallar() dentro de un try/catch), lo
 * relanza sin repetir el mensaje.
 * @param {string} mensaje
 * @param {unknown} [error]
 * @returns {never}
 */
export function fallar(mensaje, error) {
  if (esFallo(error)) throw error
  console.error(mensaje)
  if (error) console.error(ocultar(error instanceof Error ? error.message : error))
  terminar()
}

/**
 * Interrumpe el script con código 1 cuando el motivo ya se ha mostrado.
 * @returns {never}
 */
function terminar() {
  process.exitCode = 1
  throw Object.assign(new Error('El script se ha detenido.'), { [MARCA_FALLO]: true })
}
