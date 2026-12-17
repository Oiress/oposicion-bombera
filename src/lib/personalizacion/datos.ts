/**
 * Acceso a los datos de personalización de un tema, directo a Supabase desde
 * el navegador y con la sesión de la usuaria:
 *   - public.insertos (textos e imágenes entre bloques),
 *   - public.ediciones_truco (su versión de cada mnemotecnia),
 *   - el bucket privado material-personal (las imágenes).
 *
 * RLS solo deja ver y tocar lo propio en los temas que se pueden leer; los
 * CHECK de la base de datos ponen los límites. Aquí se comprueban los mismos
 * límites (LIMITES) antes de ir a la red, para avisar con un motivo claro.
 *
 * Todas las funciones lanzan DataError (src/lib/supabase/errors.ts).
 */

import { requireUserId } from '@/lib/auth/session'
import { getSupabase } from '@/lib/supabase/client'
import { DataError, toDataError, unwrap } from '@/lib/supabase/errors'
import {
  BUCKET_MATERIAL_PERSONAL,
  type InsertoCambio,
  type InsertoNuevo,
  LIMITES,
  esClaveTruco,
  FORMATO_ANCLA_PID,
  FORMATO_IMAGEN_PATH,
  type InsertoAncho,
  type EdicionTruco,
  type Inserto,
} from './tipos'

/** Cliente tipado (src/types/database.ts, con las tablas de la 0010). */
function db() {
  const supabase = getSupabase()
  if (!supabase) {
    throw new DataError('La web no está conectada a la base de datos.', 'unavailable')
  }
  return supabase
}

const INSERTO_COLUMNAS =
  'id, user_id, tema_id, ancla_pid, orden, tipo, texto, imagen_path, ancho, pie, created_at, updated_at'

const EDICION_COLUMNAS = 'user_id, tema_id, clave, titulo, emoji, contenido, updated_at'

const n = (x: number) => x.toLocaleString('es-ES')

// ── Comprobaciones ────────────────────────────────────────────────────────────

function comprobarAncla(ancla: string | null) {
  if (ancla !== null && (ancla.length > LIMITES.anclaMaxChars || !FORMATO_ANCLA_PID.test(ancla))) {
    throw new DataError('Ese sitio del tema no admite añadidos.', 'invalid')
  }
}

function comprobarTexto(texto: string) {
  if (!texto.trim()) throw new DataError('El texto está vacío.', 'invalid')
  if (texto.length > LIMITES.textoMaxChars) {
    throw new DataError(`El texto es demasiado largo (máximo ${n(LIMITES.textoMaxChars)} caracteres).`, 'too_large')
  }
}

function comprobarPie(pie: string | null) {
  if (pie && pie.length > LIMITES.pieMaxChars) {
    throw new DataError(`El pie es demasiado largo (máximo ${n(LIMITES.pieMaxChars)} caracteres).`, 'too_large')
  }
}

function comprobarOrden(orden: number) {
  if (!Number.isInteger(orden) || orden < 0 || orden > LIMITES.ordenMax) {
    throw new DataError('La posición no es válida.', 'invalid')
  }
}

// ── Insertos ──────────────────────────────────────────────────────────────────

export async function cargarInsertos(temaId: number): Promise<Inserto[]> {
  const userId = requireUserId()
  const filas = unwrap(
    await db()
      .from('insertos')
      .select(INSERTO_COLUMNAS)
      .eq('user_id', userId)
      .eq('tema_id', temaId)
      .order('created_at', { ascending: true }),
  )
  return ((filas ?? []) as Inserto[]).map(normalizarInserto)
}

function normalizarInserto(fila: Inserto): Inserto {
  return { ...fila, tema_id: Number(fila.tema_id), orden: Number(fila.orden ?? 0) }
}

/** Datos de un inserto nuevo (el resto de InsertoNuevo lo pone esta función). */
export type InsertoNuevoDatos =
  | { tipo: 'texto'; ancla_pid: string | null; orden: number; texto: string }
  | {
      tipo: 'imagen'
      ancla_pid: string | null
      orden: number
      imagen_path: string
      ancho: InsertoAncho
      pie: string | null
    }

/**
 * Crea un inserto. `id` lo genera el navegador (uno por editor): si un primer
 * intento llegó a guardarse pero se cortó la respuesta, reintentar con el
 * mismo id no lo duplica (23505) y devuelve el que ya estaba.
 */
export async function crearInserto(temaId: number, nuevo: InsertoNuevoDatos, id: string = crypto.randomUUID()): Promise<Inserto> {
  const userId = requireUserId()
  comprobarAncla(nuevo.ancla_pid)
  comprobarOrden(nuevo.orden)
  if (nuevo.tipo === 'texto') comprobarTexto(nuevo.texto)
  else {
    comprobarPie(nuevo.pie)
    if (!nuevo.imagen_path.startsWith(`${userId}/${temaId}/`) || !FORMATO_IMAGEN_PATH.test(nuevo.imagen_path)) {
      throw new DataError('La imagen no es de tu cuenta.', 'forbidden')
    }
  }
  const fila: InsertoNuevo = {
    id,
    user_id: userId,
    tema_id: temaId,
    ancla_pid: nuevo.ancla_pid,
    orden: nuevo.orden,
    tipo: nuevo.tipo,
    texto: nuevo.tipo === 'texto' ? nuevo.texto : null,
    imagen_path: nuevo.tipo === 'imagen' ? nuevo.imagen_path : null,
    ancho: nuevo.tipo === 'imagen' ? nuevo.ancho : 'completa',
    pie: nuevo.tipo === 'imagen' ? nuevo.pie || null : null,
  }
  const resultado = await db().from('insertos').insert(fila).select(INSERTO_COLUMNAS).single()
  if (resultado.error && toDataError(resultado.error).code === '23505') {
    // Ya se guardó en un intento anterior: se devuelve ese.
    const previo = unwrap(
      await db().from('insertos').select(INSERTO_COLUMNAS).eq('id', id).eq('user_id', userId).maybeSingle(),
    )
    if (previo) return normalizarInserto(previo as Inserto)
  }
  if (resultado.error) {
    throw toDataError(resultado.error, {
      too_large: 'No se ha podido guardar: has llegado al máximo de 300 añadidos en este tema o el texto es demasiado largo.',
    })
  }
  return normalizarInserto(resultado.data as Inserto)
}

/** Cambia un inserto propio. Si ya no existe, DataError 'not_found'. */
export async function cambiarInserto(id: string, cambio: InsertoCambio): Promise<Inserto> {
  const userId = requireUserId()
  if (cambio.ancla_pid !== undefined) comprobarAncla(cambio.ancla_pid)
  if (cambio.orden !== undefined) comprobarOrden(cambio.orden)
  if (cambio.texto !== undefined && cambio.texto !== null) comprobarTexto(cambio.texto)
  if (cambio.pie !== undefined) comprobarPie(cambio.pie)
  const fila = unwrap(
    await db()
      .from('insertos')
      .update(cambio)
      .eq('id', id)
      .eq('user_id', userId)
      .select(INSERTO_COLUMNAS)
      .single(),
  )
  return normalizarInserto(fila as Inserto)
}

/**
 * Borra un inserto propio y, si es una imagen, su fichero. Si la fila ya no
 * existía no es un error. Si el fichero no se puede borrar, la fila ya está
 * borrada: se avisa con `ficheroPendiente`, pero no se lanza.
 */
export async function borrarInserto(inserto: Pick<Inserto, 'id' | 'imagen_path'>): Promise<{ ficheroPendiente: boolean }> {
  const userId = requireUserId()
  unwrap(await db().from('insertos').delete().eq('id', inserto.id).eq('user_id', userId))
  if (!inserto.imagen_path) return { ficheroPendiente: false }
  try {
    await borrarImagen(inserto.imagen_path)
    return { ficheroPendiente: false }
  } catch {
    return { ficheroPendiente: true }
  }
}

// ── Imágenes (bucket privado) ─────────────────────────────────────────────────

const EXTENSION: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' }

/** Sube una imagen ya reducida a <uid>/<tema>/<uuid>.<ext>. Devuelve su ruta. */
export async function subirImagen(temaId: number, imagen: Blob): Promise<string> {
  const userId = requireUserId()
  const ext = EXTENSION[imagen.type]
  if (!ext) throw new DataError('Formato de imagen no admitido (solo WebP, JPEG o PNG).', 'invalid')
  if (imagen.size > LIMITES.imagenMaxBytes) {
    throw new DataError('La imagen ocupa demasiado incluso reducida (máximo 3 MB).', 'too_large')
  }
  const ruta = `${userId}/${temaId}/${crypto.randomUUID()}.${ext}`.toLowerCase()
  const { error } = await db()
    .storage.from(BUCKET_MATERIAL_PERSONAL)
    .upload(ruta, imagen, { contentType: imagen.type, upsert: false, cacheControl: '3600' })
  if (error) throw toDataError(error)
  return ruta
}

export async function borrarImagen(ruta: string): Promise<void> {
  const userId = requireUserId()
  if (!ruta.startsWith(`${userId}/`)) throw new DataError('La imagen no es de tu cuenta.', 'forbidden')
  const { error } = await db().storage.from(BUCKET_MATERIAL_PERSONAL).remove([ruta])
  if (error) throw toDataError(error)
}

/** URL firmadas (temporales) de imágenes propias. Ruta → URL, o null si esa no se ha podido firmar. */
export async function firmarImagenes(rutas: string[]): Promise<Map<string, string | null>> {
  const bucket = db().storage.from(BUCKET_MATERIAL_PERSONAL)
  const pares = await Promise.all(
    rutas.map(async (ruta) => {
      const { data, error } = await bucket.createSignedUrl(ruta, LIMITES.urlFirmadaSegundos)
      if (error && toDataError(error).kind === 'network') throw toDataError(error)
      return [ruta, error ? null : (data?.signedUrl ?? null)] as const
    }),
  )
  return new Map(pares)
}

// ── Ediciones de las mnemotecnias ─────────────────────────────────────────────

export async function cargarEdicionesTruco(temaId: number): Promise<EdicionTruco[]> {
  const userId = requireUserId()
  const filas = unwrap(
    await db().from('ediciones_truco').select(EDICION_COLUMNAS).eq('user_id', userId).eq('tema_id', temaId),
  )
  return ((filas ?? []) as EdicionTruco[]).map((f) => ({ ...f, tema_id: Number(f.tema_id) }))
}

export interface DatosEdicionTruco {
  titulo: string
  emoji: string | null
  contenido: string
}

export async function guardarEdicionTruco(
  temaId: number,
  clave: string,
  datos: DatosEdicionTruco,
): Promise<EdicionTruco> {
  requireUserId()
  if (!esClaveTruco(clave)) throw new DataError('Esta mnemotecnia no se puede editar.', 'invalid')
  const titulo = datos.titulo.trim()
  const emoji = datos.emoji?.trim() || null
  const contenido = datos.contenido
  if (!titulo) throw new DataError('El título no puede estar vacío.', 'invalid')
  if (titulo.length > LIMITES.tituloTrucoMaxChars) {
    throw new DataError(`El título es demasiado largo (máximo ${n(LIMITES.tituloTrucoMaxChars)} caracteres).`, 'too_large')
  }
  if (emoji && emoji.length > LIMITES.emojiTrucoMaxChars) {
    throw new DataError('El emoji es demasiado largo.', 'too_large')
  }
  if (!contenido.trim()) throw new DataError('El texto no puede estar vacío.', 'invalid')
  if (contenido.length > LIMITES.contenidoTrucoMaxChars) {
    throw new DataError(`El texto es demasiado largo (máximo ${n(LIMITES.contenidoTrucoMaxChars)} caracteres).`, 'too_large')
  }
  const fila = unwrap(
    await db()
      .from('ediciones_truco')
      .upsert(
        // Sin user_id: lo pone la base de datos (default auth.uid()). El upsert
        // de PostgREST pone en el SET todas las columnas enviadas, y la 0010
        // no da permiso para cambiar user_id: con él, guardar fallaba (42501).
        { tema_id: temaId, clave, titulo, emoji, contenido },
        { onConflict: 'user_id,tema_id,clave' },
      )
      .select(EDICION_COLUMNAS)
      .single(),
  )
  return { ...(fila as EdicionTruco), tema_id: Number((fila as EdicionTruco).tema_id) }
}

/** «Restaurar original»: borra la versión propia. Si no existía, no es un error. */
export async function borrarEdicionTruco(temaId: number, clave: string): Promise<void> {
  const userId = requireUserId()
  unwrap(
    await db()
      .from('ediciones_truco')
      .delete()
      .eq('user_id', userId)
      .eq('tema_id', temaId)
      .eq('clave', clave),
  )
}
