-- =============================================================================
-- 0011_recursos_privados.sql — Imágenes privadas de la propia web
-- =============================================================================
--
-- QUÉ HACE
--   1. Crea el bucket PRIVADO "recursos-privados" de Supabase Storage para
--      imágenes de la web que no pueden ir en el repositorio (es público) ni en
--      la web publicada: por ejemplo la ilustración de la portada,
--      "portada/futura-bombera.webp". Hasta 1 MiB por fichero; solo
--      image/webp, image/jpeg e image/png (lo hace cumplir la API de Storage
--      con la configuración del bucket).
--   2. Políticas de storage.objects:
--      - "recursos_privados_lectura" (permisiva, solo authenticated): cualquier
--        cuenta con sesión NO anónima lee los objetos del bucket (descargar,
--        URL firmada, listar).
--      - Barreras RESTRICTIVAS (AND con todas las permisivas, también con las
--        que se creen a mano): anon no hace nada en el bucket; una sesión
--        anónima de Supabase Auth no lee; y nadie, desde el navegador, sube,
--        cambia ni borra. Solo escribe el service_role
--        (scripts/subir-recursos.mts), que se salta RLS.
--      Como en 0007 y 0010, cada barrera solo mira este bucket
--      (bucket_id is distinct from 'recursos-privados'): no abre ni cierra
--      nada en temas-privados ni en material-personal.
--   3. storage.buckets: nadie desde el navegador cambia ni borra el bucket
--      (por ejemplo, para hacerlo público).
--
-- Es idempotente: se puede ejecutar varias veces.
--
-- ORDEN: después de 0010 (no depende de ella, pero va detrás). Requiere el
-- esquema storage de Supabase.
--
-- CÓMO APLICARLA
--   node --env-file=.env.local scripts/aplicar-migraciones.mts            (simula)
--   node --env-file=.env.local scripts/aplicar-migraciones.mts --aplicar  (aplica)
--   y después sube las imágenes con scripts/subir-recursos.mts.
--
-- CÓMO COMPROBARLA
--   select id, public, file_size_limit, allowed_mime_types from storage.buckets
--    where id = 'recursos-privados';
--   select policyname, permissive, cmd, roles from pg_policies
--    where schemaname = 'storage' and policyname like 'recursos_privados%';
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Bucket privado
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recursos-privados', 'recursos-privados', false, 1048576,
        array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- -----------------------------------------------------------------------------
-- 2. Políticas de storage.objects
-- -----------------------------------------------------------------------------

-- Permisiva: lectura para cualquier cuenta con sesión no anónima.
drop policy if exists "recursos_privados_lectura" on storage.objects;
create policy "recursos_privados_lectura" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'recursos-privados'
    and (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Barreras restrictivas. Sin sesión, nada del bucket.
drop policy if exists "recursos_privados_restringe_anon" on storage.objects;
create policy "recursos_privados_restringe_anon" on storage.objects
  as restrictive
  for all to anon
  using (bucket_id is distinct from 'recursos-privados')
  with check (bucket_id is distinct from 'recursos-privados');

-- Con sesión, solo lee una cuenta no anónima.
drop policy if exists "recursos_privados_restringe_lectura" on storage.objects;
create policy "recursos_privados_restringe_lectura" on storage.objects
  as restrictive
  for select to authenticated
  using (
    bucket_id is distinct from 'recursos-privados'
    or (
      (select auth.uid()) is not null
      and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    )
  );

-- Nadie sube, cambia ni borra desde el navegador.
drop policy if exists "recursos_privados_sin_insert" on storage.objects;
create policy "recursos_privados_sin_insert" on storage.objects
  as restrictive
  for insert to authenticated
  with check (bucket_id is distinct from 'recursos-privados');

drop policy if exists "recursos_privados_sin_update" on storage.objects;
create policy "recursos_privados_sin_update" on storage.objects
  as restrictive
  for update to authenticated
  using (bucket_id is distinct from 'recursos-privados')
  with check (bucket_id is distinct from 'recursos-privados');

drop policy if exists "recursos_privados_sin_delete" on storage.objects;
create policy "recursos_privados_sin_delete" on storage.objects
  as restrictive
  for delete to authenticated
  using (bucket_id is distinct from 'recursos-privados');


-- -----------------------------------------------------------------------------
-- 3. storage.buckets: el bucket no se toca desde el navegador
-- -----------------------------------------------------------------------------

drop policy if exists "recursos_privados_bucket_sin_update" on storage.buckets;
create policy "recursos_privados_bucket_sin_update" on storage.buckets
  as restrictive
  for update to anon, authenticated
  using (id is distinct from 'recursos-privados')
  with check (id is distinct from 'recursos-privados');

drop policy if exists "recursos_privados_bucket_sin_delete" on storage.buckets;
create policy "recursos_privados_bucket_sin_delete" on storage.buckets
  as restrictive
  for delete to anon, authenticated
  using (id is distinct from 'recursos-privados');
