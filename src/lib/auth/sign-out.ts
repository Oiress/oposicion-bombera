'use client'

import { flushPendingSaves } from '@/components/tema/unload-saver'
import { getSupabase } from '@/lib/supabase/client'

/** Lo más que se espera a los guardados pendientes antes de cerrar sesión. */
const FLUSH_TIMEOUT_MS = 3000

/**
 * Cierra la sesión en este navegador. Antes envía lo que el visor tenga
 * pendiente (progreso, resumen, dibujo), porque sin sesión ya no se podría
 * guardar. Solo cierra esta sesión ('local'): la cuenta puede estar abierta en
 * otros dispositivos y no se les echa.
 */
export async function signOut(): Promise<void> {
  const supabase = getSupabase()
  if (!supabase) return
  await Promise.race([
    flushPendingSaves(),
    new Promise<void>((resolve) => setTimeout(resolve, FLUSH_TIMEOUT_MS)),
  ])
  await supabase.auth.signOut({ scope: 'local' })
}
