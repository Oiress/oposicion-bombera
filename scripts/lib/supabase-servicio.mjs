// @ts-check
// Cliente de supabase-js con la clave de servidor, para los scripts.
//
// Admite las dos familias de claves de Supabase:
//   - nuevas: sb_secret_… (no es un JWT);
//   - antiguas: el JWT service_role.
// supabase-js manda la clave en la cabecera apikey (y, sin sesión, también en
// Authorization); la pasarela de Supabase acepta así las dos familias. Este
// código no construye cabeceras a mano.
//
// Nunca se usa en el navegador: la clave de servidor se salta RLS.

import { createClient } from '@supabase/supabase-js'
import { exigirClaveDeServidor, exigirEntorno, exigirUrlProyecto } from './entorno.mjs'

/** Cliente con la clave de servidor, sin sesión persistente. */
export function clienteServicio() {
  const env = exigirEntorno(['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
  const url = exigirUrlProyecto(env.NEXT_PUBLIC_SUPABASE_URL)
  const tipo = exigirClaveDeServidor(env.SUPABASE_SERVICE_ROLE_KEY)
  const cliente = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return { cliente, tipoClave: tipo }
}

/** Bucket privado de los temas (0007_almacen_temas_privados.sql). */
export const BUCKET = 'temas-privados'

/** Bucket privado de las imágenes de las usuarias (0010_personalizacion.sql). */
export const BUCKET_PERSONAL = 'material-personal'

/** Bucket privado de las imágenes de la propia web, p. ej. la ilustración de la portada (0011_recursos_privados.sql). */
export const BUCKET_RECURSOS = 'recursos-privados'
