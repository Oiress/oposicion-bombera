import type { MDXRemoteSerializeResult } from 'next-mdx-remote'
import { getSupabase } from '@/lib/supabase/client'
import { DataError, toDataError } from '@/lib/supabase/errors'
import type { TocItem } from '@/types/database'

/** Almacén privado con el contenido de los temas. */
export const TEMAS_BUCKET = 'temas-privados'

/**
 * Contenido de un tema tal como está en el almacén: el MDX ya compilado con
 * next-mdx-remote/serialize y el índice.
 * - Formato 1: las preguntas («Ponte a prueba») van dentro del tema.
 * - Formato 2: el tema va sin preguntas; su test está aparte
 *   (`<oposicion>/tests/<slug>.json`) y `preguntas` dice cuántas tiene.
 */
export interface TemaContent {
  formato: 1 | 2
  /** Preguntas del test del tema (formato 2); null si no lo dice. */
  preguntas: number | null
  oposicion: string
  slug: string
  titulo: string
  actualizado: string | null
  mdx: MDXRemoteSerializeResult
  indice: TocItem[]
}

const FORMAT_ERROR = 'El contenido de este tema tiene un formato que esta versión de la web no entiende.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseIndice(value: unknown): TocItem[] {
  if (!Array.isArray(value)) return []
  const items: TocItem[] = []
  for (const entry of value) {
    if (!isRecord(entry)) continue
    const { id, texto, nivel } = entry
    if (typeof id !== 'string' || !id || typeof texto !== 'string') continue
    const level = typeof nivel === 'number' && Number.isFinite(nivel) ? Math.min(6, Math.max(1, nivel)) : 2
    items.push({ id, text: texto, level })
  }
  return items
}

/** Valida el JSON del almacén. Lanza DataError si no tiene el formato esperado. */
export function parseTemaContent(raw: unknown): TemaContent {
  if (!isRecord(raw) || (raw.formato !== 1 && raw.formato !== 2) || !isRecord(raw.mdx)) {
    throw new DataError(FORMAT_ERROR, 'invalid')
  }
  const { compiledSource, frontmatter, scope } = raw.mdx
  if (typeof compiledSource !== 'string' || !compiledSource) {
    throw new DataError(FORMAT_ERROR, 'invalid')
  }
  const preguntas = raw.formato === 2 && typeof raw.preguntas === 'number' && Number.isInteger(raw.preguntas) && raw.preguntas >= 0
    ? raw.preguntas
    : null
  return {
    formato: raw.formato,
    preguntas,
    oposicion: typeof raw.oposicion === 'string' ? raw.oposicion : '',
    slug: typeof raw.slug === 'string' ? raw.slug : '',
    titulo: typeof raw.titulo === 'string' ? raw.titulo : '',
    actualizado: typeof raw.actualizado === 'string' ? raw.actualizado : null,
    mdx: {
      compiledSource,
      frontmatter: isRecord(frontmatter) ? frontmatter : {},
      scope: isRecord(scope) ? scope : {},
    },
    indice: parseIndice(raw.indice),
  }
}

/**
 * Descarga el contenido de un tema con la sesión actual. El almacén solo lo
 * entrega si `puede_leer_tema` lo permite; si no, responde "no encontrado".
 */
export async function downloadTemaContent(storagePath: string): Promise<TemaContent> {
  const supabase = getSupabase()
  if (!supabase) throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
  const { data, error } = await supabase.storage.from(TEMAS_BUCKET).download(storagePath)
  if (error || !data) throw toDataError(error)
  let json: unknown
  try {
    json = JSON.parse(await data.text())
  } catch {
    throw new DataError(FORMAT_ERROR, 'invalid')
  }
  return parseTemaContent(json)
}
