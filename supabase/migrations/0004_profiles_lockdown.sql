-- =============================================================================
-- 0004_profiles_lockdown.sql — Seguridad: cierra la escalada a premium
-- =============================================================================
--
-- QUÉ CORRIGE
--   1. 0001_init.sql creó la política "own_profile_update" (UPDATE de la propia
--      fila de public.profiles sin limitar columnas ni WITH CHECK) y Supabase
--      concede por defecto INSERT/UPDATE/DELETE a anon y authenticated. Con la
--      clave anon y su propio JWT, cualquier usuario podía hacer
--        PATCH /rest/v1/profiles?id=eq.<su id>   {"role":"premium"}
--      y saltarse el muro de pago.
--      Ahora anon y authenticated solo pueden LEER su perfil. El rol y la
--      suscripción solo los cambia el service_role (hoy /api/dev/promote,
--      mañana el webhook de Stripe), que se salta RLS.
--      El REVOKE es a nivel de tabla, así que también cubre las columnas
--      stripe_* / subscription_* / cancel_at_period_end que añade la 0003 de
--      Stripe, tanto si esta migración se aplica antes como después de ella.
--   2. Fija search_path en public.set_updated_at() y public.handle_new_user()
--      (aviso "function_search_path_mutable" del linter de Supabase) y quita a
--      anon/authenticated el permiso de ejecutar handle_new_user(), que es
--      SECURITY DEFINER. Ninguna de las dos cambia de comportamiento: sus
--      cuerpos solo usan nombres cualificados (public.profiles) o funciones de
--      pg_catalog (now()), que siempre está en la ruta de búsqueda.
--
-- Es idempotente: se puede ejecutar varias veces y no depende de la 0003.
--
-- CÓMO APLICARLA
--   - Supabase Studio: SQL Editor -> pegar este fichero -> Run.
--   - CLI: `supabase db push` (con el proyecto enlazado: `supabase link`).
--
-- CÓMO COMPROBARLA (ver también el informe de la Ronda 1)
--   Con la clave anon y el access_token de un usuario free:
--     curl -X PATCH "$SUPABASE_URL/rest/v1/profiles?id=eq.$USER_ID" \
--       -H "apikey: $ANON_KEY" -H "Authorization: Bearer $USER_JWT" \
--       -H "Content-Type: application/json" -H "Prefer: return=representation" \
--       -d '{"role":"premium"}'
--   Antes: 200 y la fila con role "premium". Después: 401/403 con
--   code "42501" ("permission denied for table profiles").
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. profiles: solo lectura para los usuarios
-- -----------------------------------------------------------------------------

-- La política de UPDATE del propio perfil desaparece.
drop policy if exists "own_profile_update" on public.profiles;

-- Sin privilegios de escritura a nivel de tabla (cubre también columnas futuras).
-- SELECT se mantiene: lo filtra la política "own_profile_select".
revoke insert, update, delete, truncate, references, trigger
  on table public.profiles
  from anon, authenticated, public;

-- El service_role conserva todos los privilegios (por si alguien los tocó a mano).
grant select, insert, update, delete
  on table public.profiles
  to service_role;

-- Si en el futuro el usuario debe poder editar una columna concreta de su
-- perfil (p. ej. display_name), se concede SOLO esa columna y se añade una
-- política con WITH CHECK. Nunca "grant update on table public.profiles":
-- volvería a abrir role y las columnas de Stripe.
--
--   grant update (display_name) on table public.profiles to authenticated;
--
--   create policy "own_profile_update_display_name" on public.profiles
--     for update to authenticated
--     using ((select auth.uid()) = id)
--     with check ((select auth.uid()) = id);


-- -----------------------------------------------------------------------------
-- 2. Funciones: search_path fijo
-- -----------------------------------------------------------------------------

-- Trigger de updated_at (0002_annotations.sql). Solo usa now() (pg_catalog).
alter function public.set_updated_at() set search_path = '';

-- Trigger de alta de usuario (0001_init.sql). Es SECURITY DEFINER y su cuerpo
-- ya usa el nombre cualificado public.profiles, así que basta con una ruta vacía.
alter function public.handle_new_user() set search_path = '';

-- Nadie tiene que llamarla a mano: solo la dispara el trigger on_auth_user_created,
-- y PostgreSQL no comprueba EXECUTE al disparar un trigger.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
