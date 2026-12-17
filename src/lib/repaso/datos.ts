/**
 * Taller del repaso: lecturas y escrituras de public.repaso_apartados, directas
 * desde el navegador. RLS solo deja ver y tocar las filas propias (con sesión
 * no anónima); añadir exige poder leer el tema; de una fila solo se pueden
 * cambiar `estado` y `repasado_at`.
 *
 * Todas las funciones lanzan DataError (src/lib/supabase/errors.ts) con el
 * motivo en español. El estado compartido de la interfaz está en store.ts.
 */

import { requireUserId } from '@/lib/auth/session'
import { getSupabase } from '@/lib/supabase/client'
import { DataError, toDataError, unwrap } from '@/lib/supabase/errors'
import type { Temario, TemaResumen, BloqueConTemas } from '@/lib/temario'
import {
  ANCLA_RE,
  esNivelApartado,
  REPASO_LIMITES,
  type NivelApartado,
  type RepasoApartado,
  type RepasoApartadoNuevo,
  type RepasoEstado,
} from './tipos'

function db() {
  const supabase = getSupabase()
  if (!supabase) {
    throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
  }
  return supabase
}

export const REPASO_COLUMNAS =
  'id, user_id, tema_id, ancla, titulo, nivel, orden, estado, repasado_at, created_at, updated_at'

function normalizar(fila: RepasoApartado): RepasoApartado {
  return {
    ...fila,
    tema_id: Number(fila.tema_id),
    nivel: Number(fila.nivel) as NivelApartado,
    orden: Number(fila.orden),
  }
}

// ── Lecturas ──────────────────────────────────────────────────────────────────

/** Todos los apartados propios (como mucho 2 000 por usuaria). */
export async function cargarRepasoUsuaria(): Promise<RepasoApartado[]> {
  const userId = requireUserId()
  const filas = unwrap(
    await db()
      .from('repaso_apartados')
      .select(REPASO_COLUMNAS)
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(REPASO_LIMITES.maxFilasPorUsuaria),
  )
  return ((filas ?? []) as RepasoApartado[]).map(normalizar)
}

/** Apartados propios de un tema. */
export async function cargarApartadosTema(temaId: number): Promise<RepasoApartado[]> {
  const userId = requireUserId()
  const filas = unwrap(
    await db()
      .from('repaso_apartados')
      .select(REPASO_COLUMNAS)
      .eq('user_id', userId)
      .eq('tema_id', temaId)
      .order('orden', { ascending: true }),
  )
  return ((filas ?? []) as RepasoApartado[]).map(normalizar)
}

/**
 * Oposición (slug) de cada tema de `temaIds`. Tablas de lectura pública. Los
 * temas sin bloque no forman parte del temario (ver fetchTemario) y se omiten,
 * para que el contador coincida con lo que enseña el taller.
 */
export async function cargarOposicionDeTemas(temaIds: number[]): Promise<Record<number, string>> {
  const resultado: Record<number, string> = {}
  if (temaIds.length === 0) return resultado
  const supabase = db()
  const [temas, oposiciones] = await Promise.all([
    supabase.from('temas').select('id, oposicion_id, bloque_id').in('id', temaIds),
    supabase.from('oposiciones').select('id, slug'),
  ])
  const slugDe = new Map((unwrap(oposiciones) ?? []).map((o) => [o.id, o.slug]))
  for (const tema of unwrap(temas) ?? []) {
    const slug = slugDe.get(tema.oposicion_id)
    if (slug && tema.bloque_id) resultado[Number(tema.id)] = slug
  }
  return resultado
}

// ── Escrituras ────────────────────────────────────────────────────────────────

/** Lo que hace falta para añadir un apartado (el resto lo pone la base de datos). */
export interface NuevoApartado {
  tema_id: number
  ancla: string
  titulo: string
  /** 2 a 4 (h2…h4). */
  nivel: number
  /** Posición en el índice del tema. */
  orden?: number
}

function comprobarNuevo(nuevo: NuevoApartado): NivelApartado {
  if (
    !ANCLA_RE.test(nuevo.ancla) ||
    nuevo.ancla.length > REPASO_LIMITES.anclaMaxChars ||
    !Number.isInteger(nuevo.tema_id) ||
    !esNivelApartado(nuevo.nivel)
  ) {
    throw new DataError('Este apartado no se puede añadir al Taller del repaso.', 'invalid')
  }
  return nuevo.nivel
}

/** Texto del encabezado ajustado a lo que admite la tabla. */
export function tituloParaGuardar(titulo: string): string {
  const limpio = titulo.replace(/\s+/g, ' ').trim()
  if (limpio.length <= REPASO_LIMITES.tituloMaxChars) return limpio || 'Apartado'
  return limpio.slice(0, REPASO_LIMITES.tituloMaxChars - 1).trimEnd() + '…'
}

function ordenParaGuardar(orden: number | undefined): number {
  if (orden === undefined || !Number.isFinite(orden)) return 0
  return Math.min(REPASO_LIMITES.ordenMax, Math.max(0, Math.round(orden)))
}

/**
 * Añade un apartado. Si ya estaba (otra pestaña, otro dispositivo, doble
 * clic), no falla: devuelve la fila que ya había.
 */
export async function insertarApartado(nuevo: NuevoApartado): Promise<RepasoApartado> {
  const userId = requireUserId()
  const nivel = comprobarNuevo(nuevo)
  // Sin user_id: lo pone la base de datos (default auth.uid()).
  const fila: RepasoApartadoNuevo = {
    tema_id: nuevo.tema_id,
    ancla: nuevo.ancla,
    titulo: tituloParaGuardar(nuevo.titulo),
    nivel,
    orden: ordenParaGuardar(nuevo.orden),
  }
  const { data, error } = await db()
    .from('repaso_apartados')
    .upsert(fila, { onConflict: 'user_id,tema_id,ancla', ignoreDuplicates: true })
    .select(REPASO_COLUMNAS)
  if (!error) {
    const insertada = (data ?? [])[0] as RepasoApartado | undefined
    if (insertada) return normalizar(insertada)
    // Ya estaba: el upsert no devuelve nada; se lee la que hay.
    const existente = unwrap(
      await db()
        .from('repaso_apartados')
        .select(REPASO_COLUMNAS)
        .eq('user_id', userId)
        .eq('tema_id', nuevo.tema_id)
        .eq('ancla', nuevo.ancla)
        .maybeSingle(),
    )
    if (existente) return normalizar(existente as RepasoApartado)
    throw new DataError('No se ha podido añadir el apartado. Inténtalo de nuevo.', 'unknown')
  }
  const e = error as { code?: unknown; message?: unknown }
  if (e.code === '23514' && typeof e.message === 'string' && /como mucho|max_por_usuaria/i.test(e.message)) {
    throw new DataError(
      `El Taller del repaso está lleno (como mucho ${REPASO_LIMITES.maxFilasPorUsuaria.toLocaleString('es-ES')} apartados). Quita alguno que ya tengas repasado.`,
      'too_large',
      '23514',
    )
  }
  throw toDataError(error, {
    forbidden: 'Tu cuenta no puede añadir apartados de este tema.',
    too_large: 'Este apartado no se puede añadir al Taller del repaso.',
    not_found: 'Este tema ya no existe.',
  })
}

/** Quita un apartado. Si ya no estaba, no es un error. */
export async function borrarApartado(id: string): Promise<void> {
  const userId = requireUserId()
  unwrap(await db().from('repaso_apartados').delete().eq('id', id).eq('user_id', userId))
}

/**
 * Marca un apartado como repasado o lo vuelve a dejar pendiente. Devuelve la
 * fila actualizada, o null si ya no existe.
 */
export async function cambiarEstadoApartado(
  id: string,
  estado: RepasoEstado,
): Promise<RepasoApartado | null> {
  const userId = requireUserId()
  const cambios = {
    estado,
    repasado_at: estado === 'repasado' ? new Date().toISOString() : null,
  }
  const filas = unwrap(
    await db()
      .from('repaso_apartados')
      .update(cambios)
      .eq('id', id)
      .eq('user_id', userId)
      .select(REPASO_COLUMNAS),
  )
  const fila = (filas ?? [])[0] as RepasoApartado | undefined
  return fila ? normalizar(fila) : null
}

// ── Taller: apartados de una oposición con los datos de su tema ──────────────

export interface ApartadoConTema {
  fila: RepasoApartado
  tema: Pick<TemaResumen, 'id' | 'slug' | 'numero' | 'titulo' | 'storage_path' | 'content_updated_at'>
  bloque: Pick<BloqueConTemas, 'id' | 'slug' | 'titulo' | 'orden'>
}

export interface GrupoTema {
  tema: ApartadoConTema['tema']
  apartados: ApartadoConTema[]
}

export interface GrupoBloque {
  bloque: ApartadoConTema['bloque']
  temas: GrupoTema[]
}

/**
 * Une las filas con su tema y su bloque del temario. Solo quedan las de los
 * temas de esa oposición, en el orden del temario (bloque, número) y, dentro
 * de cada tema, por `orden` (posición en el índice).
 */
export function apartadosDeOposicion(temario: Temario, filas: RepasoApartado[]): ApartadoConTema[] {
  const posicion = new Map<number, { indice: number; tema: TemaResumen; bloque: BloqueConTemas }>()
  let indice = 0
  for (const bloque of temario.bloques) {
    for (const tema of bloque.temas) posicion.set(tema.id, { indice: indice++, tema, bloque })
  }
  const resultado: Array<ApartadoConTema & { _i: number }> = []
  for (const fila of filas) {
    const p = posicion.get(fila.tema_id)
    if (!p) continue
    resultado.push({
      _i: p.indice,
      fila,
      tema: {
        id: p.tema.id,
        slug: p.tema.slug,
        numero: p.tema.numero,
        titulo: p.tema.titulo,
        storage_path: p.tema.storage_path,
        content_updated_at: p.tema.content_updated_at,
      },
      bloque: { id: p.bloque.id, slug: p.bloque.slug, titulo: p.bloque.titulo, orden: p.bloque.orden },
    })
  }
  resultado.sort(
    (a, b) =>
      a._i - b._i ||
      a.fila.orden - b.fila.orden ||
      a.fila.created_at.localeCompare(b.fila.created_at),
  )
  return resultado.map(({ _i, ...resto }) => {
    void _i
    return resto
  })
}

/** Agrupa (ya ordenados) por bloque y tema. */
export function agruparPorBloqueYTema(apartados: ApartadoConTema[]): GrupoBloque[] {
  const bloques: GrupoBloque[] = []
  for (const a of apartados) {
    let bloque = bloques[bloques.length - 1]
    if (!bloque || bloque.bloque.id !== a.bloque.id) {
      bloque = { bloque: a.bloque, temas: [] }
      bloques.push(bloque)
    }
    let tema = bloque.temas[bloque.temas.length - 1]
    if (!tema || tema.tema.id !== a.tema.id) {
      tema = { tema: a.tema, apartados: [] }
      bloque.temas.push(tema)
    }
    tema.apartados.push(a)
  }
  return bloques
}

/**
 * Lista los apartados de una oposición con los datos de su tema, pidiendo las
 * filas a la base de datos (sin pasar por el estado compartido).
 */
export async function listarRepasoOposicion(temario: Temario): Promise<ApartadoConTema[]> {
  const userId = requireUserId()
  const ids = temario.temas.map((t) => t.id)
  if (ids.length === 0) return []
  const filas = unwrap(
    await db()
      .from('repaso_apartados')
      .select(REPASO_COLUMNAS)
      .eq('user_id', userId)
      .in('tema_id', ids),
  )
  return apartadosDeOposicion(temario, ((filas ?? []) as RepasoApartado[]).map(normalizar))
}
