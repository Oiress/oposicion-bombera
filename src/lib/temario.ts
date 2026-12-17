import { getSupabase } from '@/lib/supabase/client'
import { DataError, unwrap } from '@/lib/supabase/errors'
import type { Bloque, Oposicion, Tema } from '@/types/database'

/**
 * Temario de una oposición, leído desde el navegador. oposiciones, bloques y
 * temas son de lectura pública (los títulos del temario oficial son públicos);
 * el contenido de cada tema está aparte, en el almacén privado.
 */

export type TemaResumen = Pick<
  Tema,
  | 'id'
  | 'oposicion_id'
  | 'bloque_id'
  | 'numero'
  | 'slug'
  | 'titulo'
  | 'titulo_oficial'
  | 'published'
  | 'preview_for_free'
  | 'storage_path'
  | 'content_updated_at'
  | 'tests_storage_path'
  | 'num_preguntas'
>

export interface BloqueConTemas extends Pick<Bloque, 'id' | 'slug' | 'titulo' | 'descripcion' | 'orden'> {
  temas: TemaResumen[]
}

export interface Temario {
  oposicion: Pick<Oposicion, 'id' | 'slug' | 'nombre' | 'estado'>
  bloques: BloqueConTemas[]
  /** Todos los temas en orden (bloque y número), para anterior/siguiente. */
  temas: TemaResumen[]
}

const TEMA_COLUMNS =
  'id, oposicion_id, bloque_id, numero, slug, titulo, titulo_oficial, published, preview_for_free, storage_path, content_updated_at'
/** Columnas del test de cada tema (migración 0009). */
const TEMA_TEST_COLUMNS = 'tests_storage_path, num_preguntas'

/** ¿Tiene ya test para hacer? */
export function temaConTest(tema: Pick<TemaResumen, 'published' | 'tests_storage_path' | 'num_preguntas'>): boolean {
  return tema.published && !!tema.tests_storage_path && tema.num_preguntas > 0
}

/**
 * Temas de una oposición con las columnas del test. Si la base de datos aún no
 * tiene esas columnas (42703: la migración 0009 no está aplicada), el temario
 * se lee igual, sin tests.
 */
async function fetchTemas(oposicionId: string): Promise<TemaResumen[]> {
  const supabase = getSupabase()
  if (!supabase) throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
  const conTests = await supabase
    .from('temas')
    .select(`${TEMA_COLUMNS}, ${TEMA_TEST_COLUMNS}`)
    .eq('oposicion_id', oposicionId)
    .order('numero', { ascending: true })
  if (!conTests.error || (conTests.error as { code?: string }).code !== '42703') {
    return (unwrap(conTests) ?? []).map((t) => ({ ...t, num_preguntas: Number(t.num_preguntas ?? 0) }))
  }
  const sinTests = unwrap(
    await supabase.from('temas').select(TEMA_COLUMNS).eq('oposicion_id', oposicionId).order('numero', { ascending: true }),
  )
  return (sinTests ?? []).map((t) => ({ ...t, tests_storage_path: null, num_preguntas: 0 }))
}

/** ¿Tiene ya contenido para leer? */
export function temaDisponible(tema: Pick<Tema, 'published' | 'storage_path'>): boolean {
  return tema.published && !!tema.storage_path
}

/**
 * Lee el temario de la oposición `slug`. null si la oposición no está en la
 * base de datos (p. ej. aún sin datos). Lanza DataError si falla.
 */
export async function fetchTemario(slug: string): Promise<Temario | null> {
  const supabase = getSupabase()
  if (!supabase) throw new DataError('La web no está conectada a la base de datos.', 'unavailable')

  const oposicion = unwrap(
    await supabase.from('oposiciones').select('id, slug, nombre, estado').eq('slug', slug).maybeSingle(),
  )
  if (!oposicion) return null

  const [bloquesResult, temas] = await Promise.all([
    supabase
      .from('bloques')
      .select('id, slug, titulo, descripcion, orden')
      .eq('oposicion_id', oposicion.id)
      .order('orden', { ascending: true }),
    fetchTemas(oposicion.id),
  ])
  const bloques = unwrap(bloquesResult) ?? []

  // Los temas sin bloque (o con un bloque que no es de esta oposición) no son
  // parte del temario: son los temas antiguos que cargar-catalogo oculta
  // (published=false, bloque_id=null). Se omiten.
  const porBloque = new Map<string, TemaResumen[]>(bloques.map((b) => [b.id, []]))
  for (const tema of temas) {
    if (tema.bloque_id) porBloque.get(tema.bloque_id)?.push(tema)
  }

  const conTemas: BloqueConTemas[] = bloques.map((b) => ({ ...b, temas: porBloque.get(b.id) ?? [] }))

  return {
    oposicion,
    bloques: conTemas,
    temas: conTemas.flatMap((b) => b.temas),
  }
}

/** Progreso propio de los temas `temaIds` (RLS: solo filas propias). */
export async function fetchProgresos(
  userId: string,
  temaIds: number[],
): Promise<Map<number, { scroll_percent: number; aprendido: boolean }>> {
  const supabase = getSupabase()
  const result = new Map<number, { scroll_percent: number; aprendido: boolean }>()
  if (!supabase || temaIds.length === 0) return result
  const rows = unwrap(
    await supabase
      .from('progress')
      .select('tema_id, scroll_percent, aprendido')
      .eq('user_id', userId)
      .in('tema_id', temaIds),
  )
  for (const row of rows ?? []) {
    result.set(row.tema_id, {
      scroll_percent: Number(row.scroll_percent ?? 0),
      aprendido: row.aprendido === true,
    })
  }
  return result
}
