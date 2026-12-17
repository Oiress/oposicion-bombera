import { getSupabase } from '@/lib/supabase/client'
import { DataError, unwrap } from '@/lib/supabase/errors'
import type { FechaISO, PlanEstudio, PlanEstudioCambio, PlanEstudioNuevo } from './tipos'

/**
 * Acceso a public.plan_estudio desde el navegador. RLS deja ver y tocar solo
 * las filas propias (con sesión no anónima); aquí no se filtra por user_id
 * para no depender de él más que la base de datos.
 */

const COLUMNAS = 'id, user_id, oposicion_id, fecha, tema_id, texto, nota, hecho, orden, created_at, updated_at'

/** PostgREST devuelve como mucho 1000 filas por petición (max_rows). */
const PAGINA = 1000

/** Consulta sobre plan_estudio con el cliente tipado. */
function tabla() {
  const supabase = getSupabase()
  if (!supabase) throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
  return supabase.from('plan_estudio')
}

/** Elementos de la oposición entre dos fechas (incluidas), por día y orden. */
export async function listarPorRango(
  oposicionId: string,
  desde: FechaISO,
  hasta: FechaISO,
): Promise<PlanEstudio[]> {
  const filas: PlanEstudio[] = []
  for (let desdeFila = 0; ; desdeFila += PAGINA) {
    const pagina = unwrap(
      await tabla()
        .select(COLUMNAS)
        .eq('oposicion_id', oposicionId)
        .gte('fecha', desde)
        .lte('fecha', hasta)
        .order('fecha', { ascending: true })
        .order('orden', { ascending: true })
        .order('created_at', { ascending: true })
        .range(desdeFila, desdeFila + PAGINA - 1),
    ) as PlanEstudio[] | null
    filas.push(...(pagina ?? []).map(normalizar))
    if (!pagina || pagina.length < PAGINA) return filas
  }
}

/**
 * Qué tema lleva cada elemento con tema, en todas las fechas (para la
 * cobertura por bloque: temas planificados al menos una vez).
 */
export async function listarTemasPlanificados(oposicionId: string): Promise<Array<{ id: string; tema_id: number }>> {
  const filas: Array<{ id: string; tema_id: number }> = []
  for (let desdeFila = 0; ; desdeFila += PAGINA) {
    const pagina = unwrap(
      await tabla()
        .select('id, tema_id')
        .eq('oposicion_id', oposicionId)
        .not('tema_id', 'is', null)
        .order('id', { ascending: true })
        .range(desdeFila, desdeFila + PAGINA - 1),
    ) as Array<{ id: string; tema_id: number }> | null
    filas.push(...(pagina ?? []))
    if (!pagina || pagina.length < PAGINA) return filas
  }
}

export async function crearElemento(nuevo: PlanEstudioNuevo): Promise<PlanEstudio> {
  const fila = unwrap(await tabla().insert(nuevo).select(COLUMNAS).single()) as PlanEstudio
  return normalizar(fila)
}

export async function actualizarElemento(id: string, cambio: PlanEstudioCambio): Promise<PlanEstudio> {
  const fila = unwrap(await tabla().update(cambio).eq('id', id).select(COLUMNAS).single()) as PlanEstudio
  return normalizar(fila)
}

export async function borrarElemento(id: string): Promise<void> {
  // Sin select: con RLS, borrar una fila ajena o ya borrada no da error, y
  // para la interfaz el resultado es el mismo (ya no está).
  unwrap(await tabla().delete().eq('id', id))
}

/** La columna `date` llega como 'AAAA-MM-DD'; por si acaso, se recorta. */
function normalizar(fila: PlanEstudio): PlanEstudio {
  return { ...fila, fecha: String(fila.fecha).slice(0, 10), orden: Number(fila.orden ?? 0) }
}
