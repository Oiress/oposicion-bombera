-- =============================================================================
-- 0009_tests.sql — Tests de los temas, aparte del tema
-- =============================================================================
--
-- QUÉ HACE
--   Las preguntas de cada tema ya no van dentro del tema: scripts/subir-temas.mts
--   las separa al compilar y sube dos objetos al bucket privado temas-privados:
--     <oposicion>/<slug>.json         el tema, sin preguntas (formato 2)
--     <oposicion>/tests/<slug>.json   su test (formato 1)
--
--   1. temas: columnas tests_storage_path (ruta del test en el almacén, o null
--      si el tema no tiene preguntas) y num_preguntas (0…500). Son de lectura
--      pública, como el resto del catálogo (temas_read_all de 0001 y los
--      privilegios de 0006 ya lo cubren).
--   2. Almacén: un usuario lee el objeto de test de un tema en las MISMAS
--      condiciones que el tema (public.puede_leer_tema, de 0007). Se amplían
--      las dos políticas de lectura de 0007 (la permisiva y la restrictiva)
--      para que reconozcan tests_storage_path además de storage_path. Nada
--      más cambia: sin sesión, nada; escritura, solo service_role.
--   3. public.test_intentos: cada test hecho por un usuario (modo, recuento,
--      netas, nota, respuestas). RLS: cada usuario con sesión no anónima lee,
--      inserta y borra SUS filas; insertar en modo tema exige poder leer el
--      tema. No hay UPDATE. anon no tiene ningún privilegio.
--
-- Es idempotente: se puede ejecutar varias veces.
--
-- ORDEN: después de 0008. Se aplica igual sobre una base con 0001…0008 (la
-- de producción) que sobre una vacía tras 0001…0008.
--
-- CÓMO APLICARLA
--   node --env-file=.env.local scripts/aplicar-migraciones.mts            (simula)
--   node --env-file=.env.local scripts/aplicar-migraciones.mts --aplicar  (aplica)
--
-- CÓMO COMPROBARLA
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'temas'
--      and column_name in ('tests_storage_path', 'num_preguntas');
--   select policyname, cmd, roles from pg_policies where tablename = 'test_intentos';
--   Con la sesión de la cuenta premium, storage.from('temas-privados')
--   .download('consorcio/tests/<slug>.json') funciona; sin sesión, no.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. temas: ruta del test y número de preguntas
-- -----------------------------------------------------------------------------

alter table public.temas
  add column if not exists tests_storage_path text,
  add column if not exists num_preguntas      integer not null default 0;

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('temas_tests_storage_path_formato',
       'check (tests_storage_path is null or (tests_storage_path ~ ''^[a-z0-9]+(-[a-z0-9]+)*/tests/[a-z0-9]+(-[a-z0-9]+)*\.json$'' and char_length(tests_storage_path) <= 160))'),
      ('temas_tests_storage_path_key',
       'unique (tests_storage_path)'),
      ('temas_num_preguntas_rango',
       'check (num_preguntas between 0 and 500)'),
      -- Hay test si y solo si hay preguntas: la web puede fiarse de num_preguntas.
      ('temas_tests_coherente',
       'check ((tests_storage_path is null) = (num_preguntas = 0))'),
      -- Para la clave foránea compuesta de test_intentos (tema de la misma oposición).
      ('temas_id_oposicion_key',
       'unique (id, oposicion_id)')
    ) as t(name, def)
  loop
    if not exists (
      select 1 from pg_constraint
       where conrelid = 'public.temas'::regclass and conname = c.name
    ) then
      execute format('alter table public.temas add constraint %I %s', c.name, c.def);
    end if;
  end loop;
end
$$;

comment on column public.temas.tests_storage_path is
  'Ruta del JSON de test en el bucket temas-privados (<oposicion>/tests/<slug>.json); null si el tema no tiene preguntas.';
comment on column public.temas.num_preguntas is
  'Número de preguntas del test del tema (0 = sin test). Lo pone scripts/subir-temas.mts.';


-- -----------------------------------------------------------------------------
-- 2. Almacén: el test se lee como su tema
-- -----------------------------------------------------------------------------
-- Mismas políticas que en 0007, con "storage_path = name" ampliado a
-- "storage_path = name o tests_storage_path = name". Las demás políticas de
-- 0007 (lectura anon, insert, update y delete restrictivas; bucket) no cambian.

drop policy if exists "temas_privados_lectura" on storage.objects;
create policy "temas_privados_lectura" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'temas-privados'
    and exists (
      select 1
        from public.temas t
       where (t.storage_path = storage.objects.name or t.tests_storage_path = storage.objects.name)
         and public.puede_leer_tema(t.id)
    )
  );

drop policy if exists "temas_privados_restringe_lectura" on storage.objects;
create policy "temas_privados_restringe_lectura" on storage.objects
  as restrictive
  for select to authenticated
  using (
    bucket_id is distinct from 'temas-privados'
    or exists (
      select 1
        from public.temas t
       where (t.storage_path = storage.objects.name or t.tests_storage_path = storage.objects.name)
         and public.puede_leer_tema(t.id)
    )
  );


-- -----------------------------------------------------------------------------
-- 3. test_intentos
-- -----------------------------------------------------------------------------

-- Forma de "respuestas": array de hasta 200 objetos
--   {"id": "<slug>:<10 hex>[-n]", "elegida": "a" | "b" | "c" | "d" | null}
-- con solo esas dos claves. Función inmutable para poder usarla en un CHECK.
create or replace function public.test_respuestas_validas(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 200
     and not exists (
       select 1
         from jsonb_array_elements(p) as e(v)
        where jsonb_typeof(e.v) is distinct from 'object'
           or (select count(*) from jsonb_object_keys(e.v)) <> 2
           or not (e.v ? 'id' and e.v ? 'elegida')
           or jsonb_typeof(e.v -> 'id') is distinct from 'string'
           or char_length(e.v ->> 'id') > 100
           or (e.v ->> 'id') !~ '^[a-z0-9]+(-[a-z0-9]+)*:[0-9a-f]{10}(-[0-9]+)?$'
           or not (jsonb_typeof(e.v -> 'elegida') = 'null'
                   or (e.v ->> 'elegida') in ('a', 'b', 'c', 'd'))
     );
$$;

comment on function public.test_respuestas_validas(jsonb) is
  'CHECK de test_intentos.respuestas: array (<= 200) de {"id": id de pregunta, "elegida": a|b|c|d|null}.';

revoke execute on function public.test_respuestas_validas(jsonb) from public, anon;
grant  execute on function public.test_respuestas_validas(jsonb) to authenticated, service_role;

create table if not exists public.test_intentos (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  oposicion_id uuid not null references public.oposiciones (id) on delete cascade,
  modo         text not null,
  tema_id      integer,
  bloque_id    uuid,
  total        integer not null,
  aciertos     integer not null,
  errores      integer not null,
  blancos      integer not null,
  netas        numeric(6, 2) not null,
  nota         numeric(4, 2) not null,
  duracion_s   integer,
  respuestas   jsonb not null,
  created_at   timestamptz not null default now(),
  constraint test_intentos_modo_valores
    check (modo in ('tema', 'bloque', 'simulacro', 'fallos')),
  -- tema_id solo (y siempre) en modo tema; bloque_id solo (y siempre) en modo bloque.
  constraint test_intentos_tema_segun_modo
    check ((modo = 'tema') = (tema_id is not null)),
  constraint test_intentos_bloque_segun_modo
    check ((modo = 'bloque') = (bloque_id is not null)),
  -- El tema y el bloque son de la misma oposición que el intento.
  constraint test_intentos_tema_fk
    foreign key (tema_id, oposicion_id) references public.temas (id, oposicion_id) on delete cascade,
  constraint test_intentos_bloque_fk
    foreign key (bloque_id, oposicion_id) references public.bloques (id, oposicion_id) on delete cascade,
  constraint test_intentos_total_rango
    check (total between 1 and 200),
  constraint test_intentos_recuentos
    check (aciertos >= 0 and errores >= 0 and blancos >= 0 and aciertos + errores + blancos = total),
  constraint test_intentos_netas_rango
    check (netas between -200 and 200),
  constraint test_intentos_nota_rango
    check (nota between 0 and 10),
  constraint test_intentos_duracion_rango
    check (duracion_s is null or duracion_s between 0 and 86400),
  constraint test_intentos_respuestas_tamano
    check (octet_length(respuestas::text) <= 65536),
  constraint test_intentos_respuestas_forma
    check (public.test_respuestas_validas(respuestas))
);

comment on table public.test_intentos is
  'Tests hechos por cada usuario (modo tema, bloque, simulacro o fallos). Solo sus filas; sin UPDATE.';

create index if not exists test_intentos_user_created_idx
  on public.test_intentos (user_id, created_at desc);
-- Para los borrados en cascada de temas y bloques.
create index if not exists test_intentos_tema_idx   on public.test_intentos (tema_id)   where tema_id is not null;
create index if not exists test_intentos_bloque_idx on public.test_intentos (bloque_id) where bloque_id is not null;

alter table public.test_intentos enable row level security;

drop policy if exists "test_intentos_select_propias" on public.test_intentos;
create policy "test_intentos_select_propias" on public.test_intentos
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "test_intentos_insert_propias" on public.test_intentos;
create policy "test_intentos_insert_propias" on public.test_intentos
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (tema_id is null or public.puede_leer_tema(tema_id))
  );

drop policy if exists "test_intentos_delete_propias" on public.test_intentos;
create policy "test_intentos_delete_propias" on public.test_intentos
  for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Privilegios: nada para anon. authenticated lee, inserta (sin poder fijar id
-- ni created_at) y borra; no actualiza.
revoke all on table public.test_intentos from anon, authenticated, public;
grant select, delete on table public.test_intentos to authenticated;
grant insert (user_id, oposicion_id, modo, tema_id, bloque_id, total, aciertos, errores,
              blancos, netas, nota, duracion_s, respuestas)
  on table public.test_intentos to authenticated;
grant all on table public.test_intentos to service_role;

do $$
declare
  s text := pg_get_serial_sequence('public.test_intentos', 'id');
begin
  if s is not null then
    execute format('revoke all on sequence %s from anon, authenticated, public', s);
    execute format('grant usage, select on sequence %s to service_role', s);
  end if;
end
$$;
