import { getSupabase } from '@/lib/supabase/client'
import { DataError, toDataError } from '@/lib/supabase/errors'
import { esLetra, LETRAS, type OpcionTest, type PreguntaTest, type TestTema } from './tipos'

/** El mismo almacén privado que los temas. */
export const TESTS_BUCKET = 'temas-privados'

const FORMAT_ERROR = 'El test de este tema tiene un formato que esta versión de la web no entiende.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function texto(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function parseOpciones(value: unknown): OpcionTest[] | null {
  if (!Array.isArray(value) || value.length !== LETRAS.length) return null
  const opciones: OpcionTest[] = []
  for (let i = 0; i < LETRAS.length; i++) {
    const o: unknown = value[i]
    // Exactamente a, b, c, d y en ese orden: las explicaciones citan letras.
    if (!isRecord(o) || o.letra !== LETRAS[i] || typeof o.html !== 'string') return null
    opciones.push({ letra: LETRAS[i], html: o.html })
  }
  return opciones
}

function parsePregunta(value: unknown, slug: string): PreguntaTest | null {
  if (!isRecord(value)) return null
  const { id, n, enunciado, respuesta, explicacion } = value
  const opciones = parseOpciones(value.opciones)
  if (typeof id !== 'string' || !id.startsWith(`${slug}:`) || id.length > 120) return null
  if (!opciones || !esLetra(respuesta)) return null
  if (typeof enunciado !== 'string' || !enunciado.trim()) return null
  return {
    id,
    n: typeof n === 'number' && Number.isFinite(n) ? n : 0,
    enunciado,
    opciones,
    respuesta,
    explicacion: texto(explicacion),
  }
}

/**
 * Valida el JSON del test. Las preguntas mal formadas se descartan (el
 * compilador ya no deja subirlas); si no queda ninguna, DataError.
 */
export function parseTestTema(raw: unknown): TestTema {
  if (!isRecord(raw) || raw.formato !== 1 || typeof raw.slug !== 'string' || !Array.isArray(raw.preguntas)) {
    throw new DataError(FORMAT_ERROR, 'invalid')
  }
  const slug = raw.slug
  const vistas = new Set<string>()
  const preguntas: PreguntaTest[] = []
  for (const p of raw.preguntas) {
    const pregunta = parsePregunta(p, slug)
    if (!pregunta || vistas.has(pregunta.id)) continue
    vistas.add(pregunta.id)
    preguntas.push(pregunta)
  }
  if (preguntas.length === 0) throw new DataError(FORMAT_ERROR, 'invalid')
  return {
    formato: 1,
    oposicion: texto(raw.oposicion),
    slug,
    titulo: texto(raw.titulo),
    bloque: texto(raw.bloque),
    numero: typeof raw.numero === 'number' ? raw.numero : 0,
    actualizado: typeof raw.actualizado === 'string' ? raw.actualizado : null,
    preguntas,
  }
}

// Caché por pestaña: un simulacro descarga muchos tests y la revisión o el
// repaso de fallos vuelven a pedir los mismos. Va ligada al usuario.
const cache = new Map<string, Promise<TestTema>>()

/**
 * Descarga el test de un tema con la sesión actual. El almacén solo lo
 * entrega si el usuario puede leer el tema (`puede_leer_tema`); si no,
 * responde «no encontrado».
 */
export function downloadTest(userId: string, storagePath: string): Promise<TestTema> {
  const key = `${userId}|${storagePath}`
  const cached = cache.get(key)
  if (cached) return cached
  const promise = (async () => {
    const supabase = getSupabase()
    if (!supabase) throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
    const { data, error } = await supabase.storage.from(TESTS_BUCKET).download(storagePath)
    if (error || !data) throw toDataError(error)
    let json: unknown
    try {
      json = JSON.parse(await data.text())
    } catch {
      throw new DataError(FORMAT_ERROR, 'invalid')
    }
    return parseTestTema(json)
  })()
  cache.set(key, promise)
  promise.catch(() => cache.delete(key))
  return promise
}

/** Hace `tarea` con cada elemento, de `concurrencia` en `concurrencia`. */
export async function enParalelo<T, R>(lista: readonly T[], tarea: (x: T) => Promise<R>, concurrencia = 6): Promise<R[]> {
  const out: R[] = new Array(lista.length)
  let siguiente = 0
  async function trabajador() {
    while (siguiente < lista.length) {
      const i = siguiente++
      out[i] = await tarea(lista[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrencia, lista.length) }, trabajador))
  return out
}
