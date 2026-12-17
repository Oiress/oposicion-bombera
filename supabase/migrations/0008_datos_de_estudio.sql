-- =============================================================================
-- 0008_datos_de_estudio.sql — Anotaciones, resúmenes, dibujos y progreso
-- =============================================================================
--
-- QUÉ HACE
--   La web es estática: el navegador escribe directamente en estas tablas por
--   PostgREST con la clave anon y el JWT del usuario. Toda la seguridad está
--   aquí.
--   1. annotations, summaries, drawings y progress:
--      - Se sustituyen las políticas "own_*_all" de 0002 por una por orden,
--        solo para authenticated:
--          select / insert / update: fila propia Y tema que el usuario puede
--            leer (public.puede_leer_tema, de 0007).
--          delete: fila propia (aunque ya no pueda leer el tema: el usuario
--            siempre puede borrar sus datos).
--      - anon no tiene ningún privilegio sobre ellas.
--      - authenticated: select, insert, update y delete (sin truncate,
--        references ni trigger).
--      Los límites de tamaño de 0005 siguen valiendo.
--   2. annotations.color admite 'yellow', 'green', 'blue', 'orange', 'cyan' y
--      'pink'. Los cinco colores del método de subrayado: azul (estructura y artículos),
--      verde (concepto), amarillo (literal), naranja (enumeraciones) y cian
--      (cifras). 'pink' queda solo por los datos antiguos.
--   3. progress gana "aprendido" (la llama coloreada) y "aprendido_at". Un
--      trigger pone aprendido_at al marcarlo y lo borra al desmarcarlo.
--   4. profiles: anon pierde también el SELECT (0004 ya le quitó la escritura).
--      El usuario con sesión sigue leyendo solo su perfil.
--   5. Barrido de seguridad: RLS activado en todas las tablas de public. Las
--      que no tienen ninguna política (p. ej. stripe_events, de la 0003 de
--      Stripe aplicada a mano en producción) quedan solo para el service_role.
--
-- CONVIVE CON 0003_stripe (rama origin/fase-3-stripe): no toca sus columnas de
-- profiles ni stripe_events, salvo para cerrarlas a anon y authenticated.
--
-- Es idempotente: se puede ejecutar varias veces.
--
-- ORDEN: después de 0007.
--
-- CÓMO COMPROBARLA
--   select tablename, policyname, cmd, roles from pg_policies
--    where schemaname = 'public' and tablename in ('annotations','summaries','drawings','progress')
--    order by 1, 2;
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Políticas: solo filas propias y solo en temas legibles
-- -----------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['annotations', 'summaries', 'drawings', 'progress']
  loop
    execute format('alter table public.%I enable row level security', t);

    -- Políticas antiguas (0002) y nuevas, para poder repetir la migración.
    execute format('drop policy if exists %I on public.%I', 'own_' || t || '_all', t);
    execute format('drop policy if exists %I on public.%I', t || '_select_propias', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_propias', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_propias', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_propias', t);

    execute format($p$
      create policy %I on public.%I
        for select to authenticated
        using ((select auth.uid()) = user_id and public.puede_leer_tema(tema_id))
    $p$, t || '_select_propias', t);

    execute format($p$
      create policy %I on public.%I
        for insert to authenticated
        with check ((select auth.uid()) = user_id and public.puede_leer_tema(tema_id))
    $p$, t || '_insert_propias', t);

    execute format($p$
      create policy %I on public.%I
        for update to authenticated
        using ((select auth.uid()) = user_id and public.puede_leer_tema(tema_id))
        with check ((select auth.uid()) = user_id and public.puede_leer_tema(tema_id))
    $p$, t || '_update_propias', t);

    execute format($p$
      create policy %I on public.%I
        for delete to authenticated
        using ((select auth.uid()) = user_id)
    $p$, t || '_delete_propias', t);

    -- Privilegios: nada para anon; lo justo para authenticated.
    execute format('revoke all on table public.%I from anon, public', t);
    execute format('revoke truncate, references, trigger on table public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end
$$;


-- La web guarda summaries, drawings y progress con upsert on_conflict
-- (user_id, tema_id). 0002 los crea con esa clave primaria; en producción se
-- aplicó a mano, así que se comprueba y, si faltara, se crea un índice único.
do $$
declare
  t text;
begin
  foreach t in array array['summaries', 'drawings', 'progress']
  loop
    if not exists (
      select 1
        from pg_index i
       where i.indrelid = format('public.%I', t)::regclass
         and i.indisunique
         and i.indnatts = 2
         and (select array_agg(a.attname::text order by a.attname)
                from pg_attribute a
               where a.attrelid = i.indrelid and a.attnum = any (i.indkey))
             = array['tema_id', 'user_id']
    ) then
      execute format('create unique index %I on public.%I (user_id, tema_id)', t || '_user_tema_key', t);
      raise notice '0008: creado índice único (user_id, tema_id) en %', t;
    end if;
  end loop;
end
$$;


-- -----------------------------------------------------------------------------
-- 2. Colores de subrayado
-- -----------------------------------------------------------------------------

-- La restricción de 0002 se creó en línea: su nombre es annotations_color_check.
alter table public.annotations drop constraint if exists annotations_color_check;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.annotations'::regclass
       and conname = 'annotations_color_valores'
  ) then
    -- Admite todo lo que admitía la anterior: no hace falta NOT VALID.
    alter table public.annotations add constraint annotations_color_valores
      check (color is null or color in ('yellow', 'green', 'blue', 'orange', 'cyan', 'pink'));
  end if;
end
$$;


-- -----------------------------------------------------------------------------
-- 3. Progreso: "aprendido"
-- -----------------------------------------------------------------------------

alter table public.progress
  add column if not exists aprendido    boolean not null default false,
  add column if not exists aprendido_at timestamptz;

create or replace function public.progress_set_aprendido_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- La fecha la pone siempre la base de datos; lo que mande el cliente se ignora.
  if new.aprendido then
    if tg_op = 'UPDATE' and old.aprendido then
      new.aprendido_at := coalesce(old.aprendido_at, now());  -- se conserva la primera
    else
      new.aprendido_at := now();
    end if;
  else
    new.aprendido_at := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.progress_set_aprendido_at() from public, anon, authenticated;

drop trigger if exists progress_set_aprendido_at on public.progress;
create trigger progress_set_aprendido_at
  before insert or update on public.progress
  for each row execute function public.progress_set_aprendido_at();

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.progress'::regclass
       and conname = 'progress_aprendido_coherente'
  ) then
    alter table public.progress add constraint progress_aprendido_coherente
      check (aprendido or aprendido_at is null);
  end if;
end
$$;


-- -----------------------------------------------------------------------------
-- 4. profiles: anon no lee nada
-- -----------------------------------------------------------------------------

revoke all on table public.profiles from anon;

-- La web lee el rol de su propio perfil. 0001 crea own_profile_select; si en
-- el proyecto real faltara, se crea igual.
do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'profiles' and policyname = 'own_profile_select'
  ) then
    create policy "own_profile_select" on public.profiles
      for select to authenticated using ((select auth.uid()) = id);
  end if;
end
$$;
grant select on table public.profiles to authenticated;


-- -----------------------------------------------------------------------------
-- 5. Barrido: RLS en TODAS las tablas de public
-- -----------------------------------------------------------------------------
-- En producción hay tablas que no crea este repositorio (por ejemplo
-- stripe_events, de la 0003 de la rama de Stripe, aplicada a mano). Toda tabla
-- de public queda con RLS activado, y la que no tenga ninguna política queda
-- solo para el service_role: sin privilegios para anon ni authenticated.
-- Las tablas que se creen después deben hacer lo mismo en su migración.

do $$
declare
  r record;
begin
  for r in
    select c.oid::regclass as tabla, c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
  loop
    execute format('alter table %s enable row level security', r.tabla);
    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = r.relname
    ) then
      execute format('revoke all on table %s from anon, authenticated, public', r.tabla);
      execute format('grant all on table %s to service_role', r.tabla);
      raise notice '0008: % sin políticas: solo service_role', r.tabla;
    end if;
  end loop;
end
$$;
