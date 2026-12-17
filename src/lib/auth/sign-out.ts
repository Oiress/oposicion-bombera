'use client'

import { flushPendingSaves } from '@/components/tema/unload-saver'
import { limpiarDatosLocalesDeEstudio } from '@/lib/datos-locales'
import { getSupabase } from '@/lib/supabase/client'

/** Lo más que se espera a los guardados pendientes antes de cerrar sesión. */
const FLUSH_TIMEOUT_MS = 3000

/**
 * Cierra la sesión en este navegador. Antes envía lo que el visor tenga
 * pendiente (progreso, resumen, dibujo), porque sin sesión ya no se podría
 * guardar. Solo cierra esta sesión ('local'): la cuenta puede estar abierta en
 * otros dispositivos y no se les echa. Después borra del navegador los datos
 * de estudio guardados en local (tests a medias…), no las preferencias.
 */
export async function signOut(): Promise<void> {
  const supabase = getSupabase()
  if (!supabase) return
  await Promise.race([
    flushPendingSaves(),
    new Promise<void>((resolve) => setTimeout(resolve, FLUSH_TIMEOUT_MS)),
  ])
  await supabase.auth.signOut({ scope: 'local' })
  limpiarDatosLocalesDeEstudio()
}
