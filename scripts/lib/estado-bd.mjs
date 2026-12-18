// @ts-check
// Consulta de estado de la base de datos (una sola sentencia SELECT).
//
// La CLI de Supabase ejecuta una sentencia por llamada y en modo --read-only
// solo admite SELECT/WITH, así que todo se resuelve en un único SELECT que no
// falla aunque falten tablas, esquemas o el registro de migraciones:
//   - to_regclass() devuelve null si la tabla no existe;
//   - query_to_xml() ejecuta una consulta dinámica (recuentos, listas) solo en
//     la rama del CASE en la que la tabla existe.

import fs from 'node:fs'
import path from 'node:path'
import { consultarSoloLectura } from './cli-supabase.mjs'
import { RAIZ } from './entorno.mjs'

/**
 * @typedef {{
 *   servidor: string,
 *   tablas: Record<string, number | null>,
 *   deteccion: Record<string, boolean>,
 *   registro_cli: string[] | null,
 *   trigger_alta_usuario: boolean,
 *   rls: Record<string, boolean>,
 *   politicas: { tabla: string, nombre: string, tipo: string, orden: string, roles: string }[],
 *   privilegios: { tabla: string, rol: string, p: string }[],
 *   bucket: string[] | null,
 *   objetos_temas_privados: number | null,
 *   objetos_tests: number | null,
 *   objetos_material_personal: number | null,
 *   objetos_recursos_privados: number | null,
 *   usuarios: string[] | null,
 * }} Estado
 */

/**
 * Lee el estado de la base de datos (una consulta de solo lectura).
 * @param {string} dbUrl
 * @returns {Promise<Estado>}
 */
export async function leerEstado(dbUrl) {
  const filas = await consultarSoloLectura(dbUrl, consultaDeEstado())
  const estado = filas[0]?.estado
  if (!estado) throw new Error('La consulta de estado no devolvió datos.')
  return typeof estado === 'string' ? JSON.parse(estado) : estado
}

/**
 * Cada migración local con si sus objetos existen y si está en el registro de la CLI.
 * @param {Estado} estado
 */
export function resumenMigraciones(estado) {
  return migracionesLocales().map((m) => ({
    ...m,
    /** @type {boolean | null} */
    aplicada: DETECCION[m.version] ? Boolean(estado.deteccion[m.version]) : null,
    registrada: estado.registro_cli ? estado.registro_cli.includes(m.version) : false,
  }))
}

/** Tablas cuya existencia y número de filas se informan. */
export const TABLAS = [
  'public.profiles',
  'public.temas',
  'public.oposiciones',
  'public.bloques',
  'public.annotations',
  'public.summaries',
  'public.drawings',
  'public.progress',
  'public.test_intentos',
  'public.insertos',
  'public.ediciones_truco',
  'public.repaso_apartados',
  'public.plan_estudio',
  'public.stripe_events',
  'auth.users',
  'storage.buckets',
  'storage.objects',
  'supabase_migrations.schema_migrations',
]

/** @param {string} rol */
const hayRol = (rol) => `exists (select 1 from pg_roles where rolname = '${rol}')`
/** @param {string} nombre */
const hayRestriccion = (nombre) => `exists (select 1 from pg_constraint where conname = '${nombre}')`
/** @param {string} esquema @param {string} tabla @param {string} nombre */
const hayPolitica = (esquema, tabla, nombre) =>
  `exists (select 1 from pg_policies where schemaname = '${esquema}' and tablename = '${tabla}' and policyname = '${nombre}')`
/** @param {string} t */
const hayTabla = (t) => `to_regclass('${t}') is not null`
/** @param {string} esquema @param {string} tabla @param {string} col */
const hayColumna = (esquema, tabla, col) =>
  `exists (select 1 from information_schema.columns where table_schema = '${esquema}' and table_name = '${tabla}' and column_name = '${col}')`

/**
 * Cómo se reconoce, mirando los objetos reales, que cada migración ya está aplicada.
 * No basta con el registro de la CLI: 0001 y 0002 pudieron aplicarse a mano.
 * @type {Record<string, { descripcion: string, sql: string }>}
 */
export const DETECCION = {
  '0001': {
    descripcion: 'tablas profiles y temas',
    sql: `${hayTabla('public.profiles')} and ${hayTabla('public.temas')}`,
  },
  '0002': {
    descripcion: 'tablas annotations, summaries, drawings y progress',
    sql: ['annotations', 'summaries', 'drawings', 'progress'].map((t) => hayTabla('public.' + t)).join(' and '),
  },
  '0004': {
    descripcion: 'profiles sin UPDATE para authenticated',
    sql: `${hayTabla('public.profiles')} and ${hayRol('authenticated')}
      and not ${hayPolitica('public', 'profiles', 'own_profile_update')}
      and not coalesce(has_table_privilege('authenticated', to_regclass('public.profiles'), 'UPDATE'), true)`,
  },
  '0005': {
    descripcion: 'límites de tamaño (annotations_content_max_len)',
    sql: hayRestriccion('annotations_content_max_len'),
  },
  '0006': {
    descripcion: 'oposiciones, bloques y temas.storage_path',
    sql: `${hayTabla('public.oposiciones')} and ${hayTabla('public.bloques')}
      and ${hayColumna('public', 'temas', 'storage_path')} and ${hayRestriccion('temas_publicado_con_contenido')}`,
  },
  '0007': {
    descripcion: 'bucket temas-privados, puede_leer_tema y su política',
    sql: `exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = 'puede_leer_tema')
      and ${hayPolitica('storage', 'objects', 'temas_privados_lectura')}
      and case when to_regclass('storage.buckets') is null then false
               else (xpath('//c/text()', query_to_xml(
                      'select count(*) as c from storage.buckets where id = ''temas-privados'' and not public',
                      false, false, '')))[1]::text::int > 0 end`,
  },
  '0008': {
    descripcion: 'políticas *_propias, colores nuevos y progress.aprendido',
    sql: `${hayColumna('public', 'progress', 'aprendido')}
      and ${hayPolitica('public', 'annotations', 'annotations_select_propias')}
      and ${hayRestriccion('annotations_color_valores')}`,
  },
  '0009': {
    descripcion: 'temas.tests_storage_path, test_intentos y su política',
    sql: `${hayColumna('public', 'temas', 'tests_storage_path')}
      and ${hayColumna('public', 'temas', 'num_preguntas')}
      and ${hayTabla('public.test_intentos')}
      and ${hayPolitica('public', 'test_intentos', 'test_intentos_insert_propias')}
      and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                   and policyname = 'temas_privados_lectura' and qual like '%tests_storage_path%')`,
  },
  '0010': {
    descripcion: 'insertos, ediciones_truco, repaso_apartados, plan_estudio y bucket material-personal',
    sql: `${hayTabla('public.insertos')} and ${hayTabla('public.ediciones_truco')} and ${hayTabla('public.repaso_apartados')}
      and ${hayTabla('public.plan_estudio')}
      and ${hayPolitica('public', 'plan_estudio', 'plan_estudio_insert_propias')}
      and ${hayPolitica('public', 'insertos', 'insertos_insert_propias')}
      and ${hayPolitica('public', 'ediciones_truco', 'ediciones_truco_insert_propias')}
      and ${hayPolitica('public', 'repaso_apartados', 'repaso_apartados_insert_propias')}
      and ${hayPolitica('storage', 'objects', 'material_personal_lectura')}
      and ${hayPolitica('storage', 'objects', 'material_personal_restringe_lectura')}
      and case when to_regclass('storage.buckets') is null then false
               else (xpath('//c/text()', query_to_xml(
                      'select count(*) as c from storage.buckets where id = ''material-personal'' and not public',
                      false, false, '')))[1]::text::int > 0 end`,
  },
  '0011': {
    descripcion: 'bucket recursos-privados (imágenes privadas de la web) y sus políticas',
    sql: `${hayPolitica('storage', 'objects', 'recursos_privados_lectura')}
      and ${hayPolitica('storage', 'objects', 'recursos_privados_restringe_lectura')}
      and ${hayPolitica('storage', 'buckets', 'recursos_privados_bucket_sin_update')}
      and case when to_regclass('storage.buckets') is null then false
               else (xpath('//c/text()', query_to_xml(
                      'select count(*) as c from storage.buckets where id = ''recursos-privados'' and not public',
                      false, false, '')))[1]::text::int > 0 end`,
  },
}

/** Migraciones locales: [{ version, nombre, fichero }], en orden. */
export function migracionesLocales() {
  const dir = path.join(RAIZ, 'supabase', 'migrations')
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort()
    .map((f) => {
      const [, version, nombre] = /^(\d+)_(.+)\.sql$/.exec(f) ?? []
      return { version, nombre, fichero: path.join(dir, f) }
    })
}

// Correo enmascarado en la propia base de datos: el correo completo nunca sale.
const CORREO = `left(split_part(u.email, '@', 1), 2) || '***@' || left(split_part(u.email, '@', 2), 1) || '***'
  || coalesce(substring(split_part(u.email, '@', 2) from '\\.[^.]+$'), '')`

/** El SELECT de estado. Devuelve una fila con una columna "estado" (jsonb). */
export function consultaDeEstado() {
  const deteccion = Object.entries(DETECCION)
    .map(([v, d]) => `'${v}', (${d.sql})`)
    .join(',\n      ')
  const usuariosConPerfil = `select ${CORREO} || ' · ' || coalesce(p.role, 'SIN PERFIL') as e
      from auth.users u left join public.profiles p on p.id = u.id order by u.created_at limit 100`
  const usuariosSinPerfil = `select ${CORREO} || ' · SIN TABLA profiles' as e
      from auth.users u order by u.created_at limit 100`
  /** @param {string} sql */
  const lista = (sql) => `(select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(xpath('//e/text()',
      query_to_xml('${sql.replace(/'/g, "''")}', false, false, ''))::text[]) as x)`
  return `select jsonb_build_object(
    'servidor', current_setting('server_version'),
    'tablas', (select jsonb_object_agg(t, case when to_regclass(t) is null then null
                 else (xpath('//c/text()', query_to_xml('select count(*) as c from ' || t, false, false, '')))[1]::text::bigint end)
                 from unnest(array[${TABLAS.map((t) => `'${t}'`).join(', ')}]) as t),
    'deteccion', jsonb_build_object(
      ${deteccion}),
    'registro_cli', case when to_regclass('supabase_migrations.schema_migrations') is null then null
      else (select coalesce(jsonb_agg(v order by v), '[]'::jsonb) from unnest(xpath('//v/text()',
        query_to_xml('select version as v from supabase_migrations.schema_migrations', false, false, ''))::text[]) as v) end,
    'trigger_alta_usuario', exists (select 1 from pg_trigger where tgname = 'on_auth_user_created' and not tgisinternal),
    'rls', (select coalesce(jsonb_object_agg(n.nspname || '.' || c.relname, c.relrowsecurity), '{}'::jsonb)
              from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where c.relkind = 'r' and n.nspname in ('public', 'storage')),
    'politicas', (select coalesce(jsonb_agg(jsonb_build_object(
                    'tabla', schemaname || '.' || tablename, 'nombre', policyname,
                    'tipo', permissive, 'orden', cmd, 'roles', roles::text) order by schemaname, tablename, policyname), '[]'::jsonb)
                    from pg_policies where schemaname in ('public', 'storage')),
    'privilegios', (select coalesce(jsonb_agg(jsonb_build_object('tabla', table_name, 'rol', grantee, 'p', p) order by table_name, grantee), '[]'::jsonb)
                      from (select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as p
                              from information_schema.role_table_grants
                             where table_schema = 'public' and grantee in ('anon', 'authenticated')
                             group by 1, 2) g),
    'bucket', case when to_regclass('storage.buckets') is null then null
      else (select coalesce(jsonb_agg(x), '[]'::jsonb) from unnest(xpath('//e/text()', query_to_xml(
        'select id || '' · '' || case when public then ''PÚBLICO'' else ''privado'' end || '' · '' || coalesce(file_size_limit::text, ''sin límite'') || '' bytes'' as e from storage.buckets', false, false, ''))::text[]) as x) end,
    'objetos_temas_privados', case when to_regclass('storage.objects') is null then null
      else (xpath('//c/text()', query_to_xml('select count(*) as c from storage.objects where bucket_id = ''temas-privados''', false, false, '')))[1]::text::bigint end,
    'objetos_tests', case when to_regclass('storage.objects') is null then null
      else (xpath('//c/text()', query_to_xml('select count(*) as c from storage.objects where bucket_id = ''temas-privados'' and name like ''%/tests/%''', false, false, '')))[1]::text::bigint end,
    'objetos_material_personal', case when to_regclass('storage.objects') is null then null
      else (xpath('//c/text()', query_to_xml('select count(*) as c from storage.objects where bucket_id = ''material-personal''', false, false, '')))[1]::text::bigint end,
    'objetos_recursos_privados', case when to_regclass('storage.objects') is null then null
      else (xpath('//c/text()', query_to_xml('select count(*) as c from storage.objects where bucket_id = ''recursos-privados''', false, false, '')))[1]::text::bigint end,
    'usuarios', case when to_regclass('auth.users') is null then null
      when to_regclass('public.profiles') is null then ${lista(usuariosSinPerfil)}
      else ${lista(usuariosConPerfil)} end
  ) as estado`
}
