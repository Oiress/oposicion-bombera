// Sube al bucket privado recursos-privados (0011) las imágenes de la propia
// web que no pueden ir en el repositorio (es público): por ejemplo la
// ilustración de la portada, que la web solo enseña con sesión.
//
//   node --env-file=.env.local scripts/subir-recursos.mts --simular   (no toca nada)
//   node --env-file=.env.local scripts/subir-recursos.mts             (sube)
//
// Lee cada imagen de la carpeta privada (por defecto ../temas-web-privado,
// junto al repositorio; desde una copia de trabajo hay que definir
// TEMAS_WEB_PRIVADO_DIR) y la sube con la clave de servidor, sobrescribiendo
// la anterior (upsert). Antes comprueba que existe, que su contenido es del
// tipo que dice su extensión y que no pasa del límite del bucket (1 MiB).
// Con --simular solo hace esas comprobaciones: ni lee el entorno de Supabase
// ni se conecta.
//
// Nunca imprime claves ni correos. Termina con código 1 si alguna falla.

import fs from 'node:fs'
import path from 'node:path'
import { carpetaPrivada, fallar, leerArgumentos, ocultar, RAIZ } from './lib/entorno.mjs'
import { BUCKET_RECURSOS, clienteServicio } from './lib/supabase-servicio.mjs'

const MAX_BYTES = 1024 * 1024 // file_size_limit del bucket (0011)
// Las URL firmadas de la web duran una hora; la imagen cambia muy de vez en cuando.
const CACHE_CONTROL = '3600'

/** Imágenes que se suben: ruta dentro de la carpeta privada → ruta en el bucket. */
const RECURSOS: { local: string, destino: string }[] = [
  { local: 'portada/futura-bombera.webp', destino: 'portada/futura-bombera.webp' },
]

const TIPOS: Record<string, string> = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }

/** ¿Los primeros bytes son de una imagen del tipo indicado? */
function cuadraElTipo(bytes: Buffer, tipo: string): boolean {
  if (tipo === 'image/webp') return bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  if (tipo === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (tipo === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  return false
}

const kib = (n: number) => `${(n / 1024).toFixed(1)} KiB`

const args = leerArgumentos(['simular'])
const simular = Boolean(args.simular)
const raiz = carpetaPrivada()
if ((path.resolve(raiz).toLowerCase() + path.sep).startsWith(RAIZ.toLowerCase() + path.sep)) {
  fallar('La carpeta privada no puede estar dentro del repositorio (es público).')
}

const servicio = simular ? null : clienteServicio()
if (servicio) console.log(`Clave de servidor: ${servicio.tipoClave === 'secreta' ? 'secreta (sb_secret_…)' : 'service_role (JWT)'}`)
else console.log('SIMULACIÓN: no se toca Supabase.')
console.log(`Bucket: ${BUCKET_RECURSOS}\n`)

let fallos = 0
for (const r of RECURSOS) {
  const origen = path.join(raiz, r.local)
  const etiqueta = `${r.local} -> ${BUCKET_RECURSOS}/${r.destino}`
  const tipo = TIPOS[path.extname(r.local).toLowerCase()]
  if (!tipo || TIPOS[path.extname(r.destino).toLowerCase()] !== tipo) {
    console.log(`  FALLO ${etiqueta}: extensión no admitida (solo .webp, .jpg o .png, la misma en los dos lados)`)
    fallos++
    continue
  }
  if (!fs.existsSync(origen)) {
    console.log(`  FALLO ${etiqueta}: no existe en la carpeta privada`)
    fallos++
    continue
  }
  const bytes = fs.readFileSync(origen)
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    console.log(`  FALLO ${etiqueta}: ocupa ${kib(bytes.length)} (máximo ${kib(MAX_BYTES)})`)
    fallos++
    continue
  }
  if (!cuadraElTipo(bytes, tipo)) {
    console.log(`  FALLO ${etiqueta}: el contenido no es ${tipo}`)
    fallos++
    continue
  }
  if (!servicio) {
    console.log(`  OK    ${etiqueta} (${tipo}, ${kib(bytes.length)}): se subiría`)
    continue
  }
  const subida = await servicio.cliente.storage.from(BUCKET_RECURSOS).upload(r.destino, bytes, {
    contentType: tipo,
    upsert: true,
    cacheControl: CACHE_CONTROL,
  })
  if (subida.error) {
    console.log(`  FALLO ${etiqueta}: no se pudo subir: ${ocultar(subida.error.message)}`)
    fallos++
    continue
  }
  console.log(`  OK    ${etiqueta} (${tipo}, ${kib(bytes.length)}): subida`)
}

console.log(`\n${RECURSOS.length - fallos} bien, ${fallos} con errores.`)
// exitCode y no process.exit(): ver scripts/lib/entorno.mjs.
if (fallos) process.exitCode = 1
