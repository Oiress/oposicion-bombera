-- =============================================================================
-- 0007_almacen_temas_privados.sql — Almacén privado de los temas
-- =============================================================================
--
-- QUÉ HACE
--   1. Crea el bucket PRIVADO "temas-privados" de Supabase Storage. Cada tema
--      publicado es un objeto JSON cuya ruta es temas.storage_path (por
--      ejemplo "consorcio/general-01-constitucion.json"). Solo admite
--      application/json y hasta 10 MiB por objeto.
--   2. Crea public.puede_leer_tema(tema_id): true si hay sesión (no anónima),
--      el tema está publicado con contenido y además es preview_for_free o el
--      perfil del usuario es 'premium'. SECURITY DEFINER con search_path
--      vacío: lee temas y profiles sin depender de sus políticas.
--   3. Políticas de storage.objects:
--      - "temas_privados_lectura" (permisiva, solo authenticated): se puede
--        leer un objeto del bucket si es el storage_path de un tema que el
--        usuario puede leer.
--      - Cinco políticas RESTRICTIVAS para anon y authenticated, que se suman
--        (AND) a cualquier otra política que haya o se cree en storage.objects:
--        nadie lee del bucket lo que no permite puede_leer_tema, y nadie
--        inserta, actualiza ni borra en él. Así una política permisiva
--        demasiado amplia creada a mano (p. ej. "authenticated puede todo")
--        no abre los temas.
--      - No hay ninguna política de escritura: solo escribe el service_role
--        (scripts/subir-temas.mts), que se salta RLS.
--   4. Lo mismo para storage.buckets: nadie desde el navegador cambia ni borra
--      el bucket (por ejemplo, para hacerlo público).
--
-- Es idempotente: se puede ejecutar varias veces.
--
-- ORDEN: después de 0006 (usa temas.storage_path). Requiere el esquema storage
-- de Supabase.
--
-- CÓMO COMPROBARLA
--   select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'temas-privados';
--   select policyname, permissive, cmd, roles from pg_policies
--    where schemaname = 'storage' and policyname like 'temas_privados%';
--   Con la clave anon y sin sesión, storage.from('temas-privados').download(ruta)
--   debe fallar; con la sesión de la cuenta premium, funcionar.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Bucket privado
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('temas-privados', 'temas-privados', false, 10485760, array['application/json'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- -----------------------------------------------------------------------------
-- 2. puede_leer_tema
-- -----------------------------------------------------------------------------

create or replace function public.puede_leer_tema(p_tema_id integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.temas t
     where t.id = p_tema_id
       and t.published
       and t.storage_path is not null
       -- hay sesión y no es un usuario anónimo de Supabase Auth
       and (select auth.uid()) is not null
       and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
       and (
         t.preview_for_free
         or exists (
           select 1
             from public.profiles p
            where p.id = (select auth.uid())
              and p.role = 'premium'
         )
       )
  );
$$;

comment on function public.puede_leer_tema(integer) is
  'true si el usuario con sesión puede leer el contenido del tema: publicado con contenido y (preview_for_free o perfil premium).';

-- Supabase concede EXECUTE a anon por defecto; sin sesión siempre daría false,
-- pero no tiene por qué poder llamarla.
revoke execute on function public.puede_leer_tema(integer) from public, anon;
grant  execute on function public.puede_leer_tema(integer) to authenticated, service_role;


-- -----------------------------------------------------------------------------
-- 3. Políticas de storage.objects
-- -----------------------------------------------------------------------------

drop policy if exists "temas_privados_lectura" on storage.objects;
create policy "temas_privados_lectura" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'temas-privados'
    and exists (
      select 1
        from public.temas t
       where t.storage_path = storage.objects.name
         and public.puede_leer_tema(t.id)
    )
  );

-- Barreras restrictivas (se combinan con AND con todas las permisivas).
-- Sin sesión, nada del bucket (ni siquiera se evalúa puede_leer_tema).
drop policy if exists "temas_privados_restringe_lectura_anon" on storage.objects;
create policy "temas_privados_restringe_lectura_anon" on storage.objects
  as restrictive
  for select to anon
  using (bucket_id is distinct from 'temas-privados');

drop policy if exists "temas_privados_restringe_lectura" on storage.objects;
create policy "temas_privados_restringe_lectura" on storage.objects
  as restrictive
  for select to authenticated
  using (
    bucket_id is distinct from 'temas-privados'
    or exists (
      select 1
        from public.temas t
       where t.storage_path = storage.objects.name
         and public.puede_leer_tema(t.id)
    )
  );

drop policy if exists "temas_privados_sin_insert" on storage.objects;
create policy "temas_privados_sin_insert" on storage.objects
  as restrictive
  for insert to anon, authenticated
  with check (bucket_id is distinct from 'temas-privados');

drop policy if exists "temas_privados_sin_update" on storage.objects;
create policy "temas_privados_sin_update" on storage.objects
  as restrictive
  for update to anon, authenticated
  using (bucket_id is distinct from 'temas-privados')
  with check (bucket_id is distinct from 'temas-privados');

drop policy if exists "temas_privados_sin_delete" on storage.objects;
create policy "temas_privados_sin_delete" on storage.objects
  as restrictive
  for delete to anon, authenticated
  using (bucket_id is distinct from 'temas-privados');


-- -----------------------------------------------------------------------------
-- 4. storage.buckets: el bucket no se toca desde el navegador
-- -----------------------------------------------------------------------------

drop policy if exists "temas_privados_bucket_sin_update" on storage.buckets;
create policy "temas_privados_bucket_sin_update" on storage.buckets
  as restrictive
  for update to anon, authenticated
  using (id is distinct from 'temas-privados')
  with check (id is distinct from 'temas-privados');

drop policy if exists "temas_privados_bucket_sin_delete" on storage.buckets;
create policy "temas_privados_bucket_sin_delete" on storage.buckets
  as restrictive
  for delete to anon, authenticated
  using (id is distinct from 'temas-privados');
