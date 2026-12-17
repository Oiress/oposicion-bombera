// @ts-check
// Ejecuta la CLI de Supabase (npx supabase@VERSION) sin pasar por una shell.
//
// - La versión está fijada: las opciones de la CLI cambian entre versiones.
// - La primera vez, npx la descarga en su caché; después se ejecuta su
//   dist/supabase.js con este mismo Node y los argumentos en un array, así la
//   cadena de conexión no pasa por cmd.exe ni por el historial de la shell.
// - Nunca se imprime la salida sin pasarla por ocultar().

import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ocultar, RAIZ } from './entorno.mjs'

export const VERSION_CLI = '3.7.0'

/** @type {string | null} */
let rutaCache = null

function carpetaCacheNpm() {
  // Orden fija, sin datos del usuario: es seguro pasarla entera a la shell.
  const r = spawnSync('npm config get cache', { encoding: 'utf8', shell: true })
  const ruta = (r.stdout || '').trim()
  if (ruta) return ruta
  return process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'npm-cache')
    : path.join(os.homedir(), '.npm')
}

/** @param {string} cache */
function buscarEnCache(cache) {
  const npx = path.join(cache, '_npx')
  if (!fs.existsSync(npx)) return null
  for (const d of fs.readdirSync(npx)) {
    const pkg = path.join(npx, d, 'node_modules', 'supabase', 'package.json')
    try {
      const datos = JSON.parse(fs.readFileSync(pkg, 'utf8'))
      if (datos.version !== VERSION_CLI) continue
      const bin = typeof datos.bin === 'string' ? datos.bin : datos.bin?.supabase
      if (!bin) continue
      const ruta = path.join(path.dirname(pkg), bin)
      if (fs.existsSync(ruta)) return ruta
    } catch {
      // no es este
    }
  }
  return null
}

/** Ruta del ejecutable JS de la CLI; la descarga con npx si hace falta. */
export function rutaCli() {
  if (rutaCache) return rutaCache
  const cache = carpetaCacheNpm()
  let ruta = buscarEnCache(cache)
  if (!ruta) {
    console.log(`Descargando la CLI de Supabase ${VERSION_CLI} con npx (solo la primera vez)…`)
    // Orden fija, sin datos del usuario: es seguro pasarla entera a la shell.
    const r = spawnSync(`npx --yes supabase@${VERSION_CLI} --version`, { encoding: 'utf8', shell: true })
    if (r.status !== 0) throw new Error(`No se pudo ejecutar npx supabase@${VERSION_CLI}: ${r.stderr || r.stdout}`)
    ruta = buscarEnCache(cache)
  }
  if (!ruta) throw new Error(`No encuentro la CLI de Supabase ${VERSION_CLI} en la caché de npm (${cache}).`)
  if (!ruta.endsWith('.js')) {
    throw new Error(`La CLI de Supabase ${VERSION_CLI} no trae un lanzador JS (${path.basename(ruta)}); revisa VERSION_CLI.`)
  }
  rutaCache = ruta
  return ruta
}

/**
 * Ejecuta la CLI y devuelve su salida. stdout y stderr se devuelven ya sin secretos.
 * @param {string[]} args
 * @param {{ mostrar?: boolean }} [opciones] mostrar: reenvía stderr (sin secretos) a la consola
 * @returns {Promise<{ codigo: number, stdout: string, stderr: string, json: any }>}
 */
export function ejecutarCli(args, opciones = {}) {
  const cli = rutaCli()
  return new Promise((resolve, reject) => {
    const hijo = spawn(process.execPath, [cli, ...args, '--workdir', RAIZ], {
      cwd: RAIZ,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' },
    })
    let out = ''
    let err = ''
    hijo.stdout.on('data', (d) => (out += d))
    hijo.stderr.on('data', (d) => {
      err += d
      if (opciones.mostrar) process.stderr.write(ocultar(String(d)))
    })
    hijo.on('error', reject)
    hijo.on('close', (codigo) => {
      const stdout = ocultar(out)
      const stderr = ocultar(err)
      let json = null
      // Con --output-format json la CLI escribe un objeto JSON (a veces tras otras líneas).
      const inicio = stdout.indexOf('{')
      if (inicio >= 0) {
        try {
          json = JSON.parse(stdout.slice(inicio))
        } catch {
          json = null
        }
      }
      resolve({ codigo: codigo ?? 1, stdout, stderr, json })
    })
  })
}

/**
 * Error legible de una ejecución fallida de la CLI.
 * @param {{ stdout: string, stderr: string, json: any }} r
 */
export function mensajeDeError(r) {
  if (r.json?.error) {
    const e = r.json.error
    return `${e.code ?? 'Error'}: ${e.message ?? ''}${e.suggestion ? ` (${e.suggestion})` : ''}`
  }
  return (r.stderr || r.stdout || 'error desconocido').trim().split('\n').slice(-5).join('\n')
}

/**
 * Ejecuta UNA sentencia SELECT de solo lectura y devuelve sus filas.
 * La CLI usa el protocolo extendido: una sola sentencia por llamada.
 * @param {string} dbUrl
 * @param {string} consulta
 * @returns {Promise<any[]>}
 */
export async function consultarSoloLectura(dbUrl, consulta) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opo-sql-'))
  const fichero = path.join(tmp, 'consulta.sql')
  try {
    fs.writeFileSync(fichero, consulta)
    const r = await ejecutarCli([
      'db', 'query', `--remote=${dbUrl}`, '--read-only', '--output-format', 'json', '--file', fichero,
    ])
    if (r.codigo !== 0 || !r.json || !Array.isArray(r.json.rows)) {
      throw new Error(mensajeDeError(r))
    }
    return r.json.rows
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
