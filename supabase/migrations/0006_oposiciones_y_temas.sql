-- =============================================================================
-- 0006_oposiciones_y_temas.sql — Tres oposiciones, bloques y temas privados
-- =============================================================================
--
-- QUÉ HACE
--   1. Crea public.oposiciones (Consorcio, Alicante y AENA) y public.bloques
--      (los de cada temario). Las dos son de LECTURA PÚBLICA: el temario
--      oficial se publica en boletines y no es secreto. Solo escribe el
--      service_role (scripts/cargar-catalogo.mts).
--   2. Amplía public.temas para el modelo nuevo:
--        oposicion_id, bloque_id, titulo_oficial, storage_path y
--        content_updated_at.
--      - Todas las filas que ya existían pasan al Consorcio (oposicion_id).
--        bloque_id queda vacío hasta que cargar-catalogo las adopta (por slug
--        o por "slug_anterior" del catálogo). Las que no adopte siguen ahí,
--        sin bloque: la web solo lista temas con bloque_id.
--      - El slug deja de ser único global y pasa a ser único por oposición.
--      - Un tema se identifica por (oposición, bloque, número).
--      - "parte" (general/especifica) queda como columna heredada y admite
--        null: los temas nuevos no la usan.
--      - published = true significa "hay contenido subido al almacén":
--        exige storage_path. Las filas publicadas sin storage_path (el
--        contenido antiguo vivía en el repositorio) dejan de estarlo.
--   3. Permisos: anon y authenticated solo LEEN oposiciones, bloques y temas.
--      Nada de escritura desde el navegador (la clave anon es pública).
--
-- Es idempotente: se puede ejecutar varias veces. No borra filas.
--
-- ORDEN: después de 0001, 0002, 0004 y 0005. Antes de 0007 y 0008.
--
-- CÓMO APLICARLA
--   node --env-file=.env.local scripts/aplicar-migraciones.mts            (simula)
--   node --env-file=.env.local scripts/aplicar-migraciones.mts --aplicar  (aplica)
--   o pegar el fichero en Supabase Studio -> SQL Editor -> Run.
--
-- CÓMO COMPROBARLA
--   select slug, estado from public.oposiciones order by orden;
--   select o.slug, b.slug from public.bloques b join public.oposiciones o on o.id = b.oposicion_id;
--   select count(*) filter (where bloque_id is null) as sin_bloque, count(*) from public.temas;
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Oposiciones
-- -----------------------------------------------------------------------------

create table if not exists public.oposiciones (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null,
  nombre      text not null,
  organismo   text,
  descripcion text,
  orden       integer not null default 0,
  estado      text not null default 'en_preparacion',
  created_at  timestamptz not null default now(),
  constraint oposiciones_slug_key unique (slug),
  constraint oposiciones_slug_formato
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  constraint oposiciones_estado_valores
    check (estado in ('activa', 'en_preparacion'))
);

insert into public.oposiciones (slug, nombre, organismo, descripcion, orden, estado) values
  ('consorcio',
   'Consorcio de Bomberos de la Región de Murcia',
   'Consorcio de Extinción de Incendios y Salvamento de la Comunidad Autónoma de la Región de Murcia (CEIS)',
   'Bombero-Conductor Especialista. Bases en el BORM n.º 268, de 19/11/2026.',
   1, 'activa'),
  ('alicante',
   'Consorcio Provincial de Bomberos de Alicante',
   'Consorcio Provincial para el Servicio de Prevención y Extinción de Incendios y Salvamento de Alicante (CPBA)',
   'Bombero/a. Temario: Anexo I de las bases, BOP de Alicante n.º 101, de 28/05/2024.',
   2, 'en_preparacion'),
  ('aena',
   'Bombero/a de AENA',
   'Aena S.M.E., S.A. — Servicio de Salvamento y Extinción de Incendios (SSEI)',
   'Técnico/a de Equipamiento y Salvamento (IC10). Programa de selección de 2026.',
   3, 'en_preparacion')
on conflict (slug) do nothing;


-- -----------------------------------------------------------------------------
-- 2. Bloques
-- -----------------------------------------------------------------------------

create table if not exists public.bloques (
  id           uuid primary key default gen_random_uuid(),
  oposicion_id uuid not null references public.oposiciones (id) on delete restrict,
  slug         text not null,
  titulo       text not null,
  descripcion  text,
  orden        integer not null default 0,
  created_at   timestamptz not null default now(),
  constraint bloques_oposicion_slug_key unique (oposicion_id, slug),
  -- Para la clave foránea compuesta de temas (bloque de la misma oposición)
  constraint bloques_id_oposicion_key unique (id, oposicion_id),
  constraint bloques_slug_formato
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40)
);

create index if not exists bloques_oposicion_orden_idx
  on public.bloques (oposicion_id, orden);

-- Los bloques del Consorcio hacen falta ya: los temas existentes son suyos.
-- El resto de bloques (Alicante y AENA) los carga scripts/cargar-catalogo.mts.
insert into public.bloques (oposicion_id, slug, titulo, descripcion, orden)
select o.id, b.slug, b.titulo, b.descripcion, b.orden
  from public.oposiciones o
  cross join (values
    ('general',  'Parte general',                       'Primer ejercicio: test',                   1),
    ('bloque-1', 'Parte específica · Bloque I',         'Primer ejercicio: test',                   2),
    ('bloque-2', 'Parte específica · Bloque II',        'Cuarto ejercicio: exposición oral',        3),
    ('anexo-3',  'Anexo III · Teórico-prácticos',       'Primer ejercicio: test de cálculo',        4)
  ) as b(slug, titulo, descripcion, orden)
 where o.slug = 'consorcio'
on conflict (oposicion_id, slug) do nothing;


-- -----------------------------------------------------------------------------
-- 3. Temas: columnas nuevas
-- -----------------------------------------------------------------------------

alter table public.temas
  add column if not exists oposicion_id       uuid references public.oposiciones (id) on delete restrict,
  add column if not exists bloque_id          uuid,
  add column if not exists titulo_oficial     text,
  add column if not exists storage_path       text,
  add column if not exists content_updated_at timestamptz;

-- Las filas que ya existían son del Consorcio.
update public.temas
   set oposicion_id = (select id from public.oposiciones where slug = 'consorcio')
 where oposicion_id is null;

alter table public.temas alter column oposicion_id set not null;

-- Columna heredada: los temas nuevos no la rellenan.
alter table public.temas alter column parte drop not null;

-- published exige contenido en el almacén.
update public.temas
   set published = false
 where published and storage_path is null;


-- -----------------------------------------------------------------------------
-- 4. Temas: restricciones (solo si no existen)
-- -----------------------------------------------------------------------------

-- El slug deja de ser único global (Alicante también tendrá "general-01-…").
alter table public.temas drop constraint if exists temas_slug_key;

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('temas_oposicion_slug_key',
       'unique (oposicion_id, slug)'),
      ('temas_oposicion_bloque_numero_key',
       'unique (oposicion_id, bloque_id, numero)'),
      ('temas_storage_path_key',
       'unique (storage_path)'),
      ('temas_bloque_fk',
       'foreign key (bloque_id, oposicion_id) references public.bloques (id, oposicion_id) on delete restrict'),
      ('temas_slug_formato',
       'check (slug ~ ''^[a-z0-9]+(-[a-z0-9]+)*$'' and char_length(slug) <= 80)'),
      ('temas_numero_positivo',
       'check (numero > 0)'),
      ('temas_storage_path_formato',
       'check (storage_path is null or (storage_path ~ ''^[a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*\.json$'' and char_length(storage_path) <= 160))'),
      ('temas_publicado_con_contenido',
       'check (not published or storage_path is not null)')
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

create index if not exists temas_oposicion_orden_idx on public.temas (oposicion_id, orden);
create index if not exists temas_bloque_idx          on public.temas (bloque_id);


-- -----------------------------------------------------------------------------
-- 5. Seguridad: lectura pública, escritura solo service_role
-- -----------------------------------------------------------------------------

alter table public.oposiciones enable row level security;
alter table public.bloques     enable row level security;
alter table public.temas       enable row level security;

drop policy if exists "oposiciones_lectura_publica" on public.oposiciones;
create policy "oposiciones_lectura_publica" on public.oposiciones
  for select to anon, authenticated using (true);

drop policy if exists "bloques_lectura_publica" on public.bloques;
create policy "bloques_lectura_publica" on public.bloques
  for select to anon, authenticated using (true);

-- temas ya tiene "temas_read_all" (0001): select using (true). Se mantiene.

-- Supabase concede por defecto todo a anon y authenticated en las tablas de
-- public. Sin políticas de escritura RLS ya lo bloquea; además se quitan los
-- privilegios para que un error futuro en una política no abra la escritura.
revoke all on table public.oposiciones, public.bloques, public.temas
  from anon, authenticated, public;
grant select on table public.oposiciones, public.bloques, public.temas
  to anon, authenticated;
grant all on table public.oposiciones, public.bloques, public.temas
  to service_role;

do $$
begin
  if exists (select 1 from pg_class where oid = to_regclass('public.temas_id_seq')) then
    revoke all on sequence public.temas_id_seq from anon, authenticated, public;
    grant usage, select, update on sequence public.temas_id_seq to service_role;
  end if;
end
$$;
