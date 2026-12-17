-- =============================================================================
-- 0010_personalizacion.sql — Lo que la usuaria añade y cambia en cada tema
-- =============================================================================
--
-- QUÉ HACE
--   La web es estática: el navegador escribe directamente en estas tablas y en
--   este bucket con la clave anon y el JWT de la usuaria. Toda la seguridad
--   está aquí.
--
--   1. public.insertos: textos e imágenes que la usuaria mete en cualquier
--      sitio del tema. Cada uno va DESPUÉS del bloque cuyo data-pid es
--      ancla_pid (null = al principio del tema); "orden" ordena los que
--      comparten ancla. Un texto lleva "texto" (markdown sencillo, hasta
--      20 000 caracteres); una imagen lleva "imagen_path", la ruta de su
--      fichero en el bucket material-personal, que tiene que ser
--      <user_id>/<tema_id>/<uuid>.(webp|jpg|png) con el user_id y el tema_id
--      de la propia fila. Máximo 300 por usuaria y tema.
--   2. public.ediciones_truco: la versión de la usuaria de cada mnemotecnia
--      (<Truco>). "clave" es la prop clave="truco:<10 hex>[-n]" que
--      scripts/subir-temas.mts pone a cada <Truco> al compilar. Una fila por
--      (usuaria, tema, clave); borrarla es «Restaurar original».
--      Máximo 300 por usuaria y tema.
--   3. public.repaso_apartados («Taller del repaso»): los apartados del tema
--      (encabezados h2, h3 y h4) que la usuaria marca para repasar. "ancla"
--      es el id del encabezado (slugEncabezado en scripts/lib/mdx-tema.mjs,
--      con -2, -3… si se repite), "estado" es pendiente o repasado y
--      repasado_at tiene valor si y solo si está repasado. Un apartado una
--      sola vez por usuaria y tema. Máximo 2 000 por usuaria.
--   4. public.plan_estudio (Planificador): cada fila es algo planificado
--      para un día de una oposición: un tema de ESA oposición (la clave
--      foránea (tema_id, oposicion_id) lo asegura) o un texto libre, con
--      nota opcional, "hecho" y orden. Máximo 10 000 por usuaria. No exige
--      puede_leer_tema: el catálogo es público y planificar no da acceso al
--      contenido.
--      RLS de las cuatro tablas: cada usuaria con sesión no anónima lee,
--      cambia y borra SUS filas; insertar en insertos, ediciones_truco y
--      repaso_apartados exige además poder leer el tema
--      (public.puede_leer_tema, de 0007), y cambiar también en insertos y
--      ediciones_truco (marcar como repasado es solo de su lista). Borrar
--      no lo exige: siempre puede borrar lo suyo. anon no tiene ningún privilegio. authenticated no
--      puede fijar created_at ni updated_at (los pone la base de datos) ni
--      cambiar el dueño, el tema o el tipo de un inserto. En
--      repaso_apartados solo puede cambiar estado y repasado_at; en
--      plan_estudio, todo salvo id, user_id, created_at y updated_at.
--   5. Bucket PRIVADO "material-personal" (imágenes de los insertos): hasta
--      3 MiB por fichero; solo image/webp, image/jpeg e image/png (lo hace
--      cumplir la API de Storage con la configuración del bucket). Cada
--      usuaria lee, sube, cambia y borra solo en su carpeta <auth.uid()>/…;
--      para subir, la ruta tiene que ser <auth.uid()>/<tema_id>/<uuid>.<ext>
--      de un tema que pueda leer. anon, nada.
--      Como en 0007, además de las políticas permisivas hay barreras
--      RESTRICTIVAS: una política demasiado amplia creada a mano no abre el
--      bucket. Las barreras de temas-privados (0007 y 0009) solo afectan a
--      ese bucket (bucket_id is distinct from 'temas-privados'): no abren
--      ni cierran nada aquí, y las de aquí no tocan temas-privados.
--   6. storage.buckets: nadie desde el navegador cambia ni borra el bucket.
--
-- Borrar un tema o una usuaria borra en cascada sus insertos, ediciones,
-- apartados del taller y elementos del planificador (borrar una oposición,
-- los de esa oposición); los
-- ficheros del bucket NO se borran solos (scripts/cargar-catalogo.mts
-- --retirar-sobrantes los borra al retirar un tema).
--
-- Es idempotente: se puede ejecutar varias veces.
--
-- ORDEN: después de 0009. Se aplica igual sobre una base con 0001…0009 (la de
-- producción) que sobre una vacía tras 0001…0009. Requiere el esquema storage
-- de Supabase.
--
-- CÓMO APLICARLA
--   node --env-file=.env.local scripts/aplicar-migraciones.mts            (simula)
--   node --env-file=.env.local scripts/aplicar-migraciones.mts --aplicar  (aplica)
--
-- CÓMO COMPROBARLA
--   select tablename, policyname, cmd, roles from pg_policies
--    where tablename in ('insertos', 'ediciones_truco', 'repaso_apartados', 'plan_estudio')
--    order by 1, 2;
--   select id, public, file_size_limit, allowed_mime_types from storage.buckets
--    where id = 'material-personal';
--   select policyname, permissive, cmd, roles from pg_policies
--    where schemaname = 'storage' and policyname like 'material_personal%';
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Funciones comunes
-- -----------------------------------------------------------------------------

-- updated_at lo pone siempre la base de datos.
create or replace function public.personalizacion_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.personalizacion_updated_at() from public, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 1. insertos
-- -----------------------------------------------------------------------------

create table if not exists public.insertos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tema_id     integer not null references public.temas (id) on delete cascade,
  ancla_pid   text,
  orden       smallint not null default 0,
  tipo        text not null,
  texto       text,
  imagen_path text,
  ancho       text not null default 'completa',
  pie         text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- data-pid del bloque tras el que va (pidDe en scripts/lib/mdx-tema.mjs):
  -- p-<10 hex> o p-<10 hex>-<n>. null = al principio del tema.
  constraint insertos_ancla_pid_formato
    check (ancla_pid is null or (ancla_pid ~ '^p-[0-9a-f]{10}(-[0-9]+)?$' and char_length(ancla_pid) <= 24)),
  constraint insertos_orden_rango
    check (orden between 0 and 9999),
  constraint insertos_tipo_valores
    check (tipo in ('texto', 'imagen')),
  -- Un texto lleva texto y no imagen; una imagen, imagen y no texto.
  constraint insertos_contenido_segun_tipo
    check ((tipo = 'texto' and texto is not null and imagen_path is null)
        or (tipo = 'imagen' and imagen_path is not null and texto is null)),
  constraint insertos_texto_max_len
    check (texto is null or char_length(texto) between 1 and 20000),
  -- <user_id>/<tema_id>/<uuid>.(webp|jpg|png), con el user_id y el tema_id de la fila.
  constraint insertos_imagen_path_formato
    check (imagen_path is null or (
      imagen_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,9}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$'
      and split_part(imagen_path, '/', 1) = user_id::text
      and split_part(imagen_path, '/', 2) = tema_id::text)),
  -- Dos insertos no comparten fichero: borrar uno no deja al otro sin imagen.
  constraint insertos_imagen_path_key
    unique (imagen_path),
  constraint insertos_ancho_valores
    check (ancho in ('pequena', 'media', 'completa')),
  constraint insertos_pie_max_len
    check (pie is null or char_length(pie) <= 300)
);

comment on table public.insertos is
  'Textos e imágenes que cada usuaria añade en un tema, después del bloque ancla_pid. Solo sus filas.';
comment on column public.insertos.ancla_pid is
  'data-pid del bloque después del cual va (p-<10 hex>[-n]); null = al principio del tema.';
comment on column public.insertos.imagen_path is
  'Ruta en el bucket material-personal: <user_id>/<tema_id>/<uuid>.(webp|jpg|png).';

create index if not exists insertos_user_tema_idx on public.insertos (user_id, tema_id);
-- Para los borrados en cascada de temas.
create index if not exists insertos_tema_idx on public.insertos (tema_id);

drop trigger if exists insertos_updated_at on public.insertos;
create trigger insertos_updated_at
  before insert or update on public.insertos
  for each row execute function public.personalizacion_updated_at();

-- Máximo 300 insertos por usuaria y tema. SECURITY DEFINER: cuenta todas las
-- filas aunque RLS no dejara verlas. El bloqueo consultivo evita que dos
-- inserciones a la vez se salten el límite.
create or replace function public.insertos_limite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('insertos:' || new.user_id::text || ':' || new.tema_id::text, 0));
  select count(*) into n
    from public.insertos i
   where i.user_id = new.user_id
     and i.tema_id = new.tema_id
     and i.id <> new.id;
  if n >= 300 then
    raise exception 'insertos: como mucho 300 por tema'
      using errcode = 'check_violation', constraint = 'insertos_max_por_tema';
  end if;
  return new;
end;
$$;

revoke execute on function public.insertos_limite() from public, anon, authenticated;

drop trigger if exists insertos_limite on public.insertos;
create trigger insertos_limite
  before insert on public.insertos
  for each row execute function public.insertos_limite();

drop trigger if exists insertos_limite_al_mover on public.insertos;
create trigger insertos_limite_al_mover
  before update of user_id, tema_id on public.insertos
  for each row
  when (old.user_id is distinct from new.user_id or old.tema_id is distinct from new.tema_id)
  execute function public.insertos_limite();

alter table public.insertos enable row level security;

drop policy if exists "insertos_select_propias" on public.insertos;
create policy "insertos_select_propias" on public.insertos
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "insertos_insert_propias" on public.insertos;
create policy "insertos_insert_propias" on public.insertos
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and public.puede_leer_tema(tema_id)
  );

drop policy if exists "insertos_update_propias" on public.insertos;
create policy "insertos_update_propias" on public.insertos
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and public.puede_leer_tema(tema_id)
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and public.puede_leer_tema(tema_id)
  );

drop policy if exists "insertos_delete_propias" on public.insertos;
create policy "insertos_delete_propias" on public.insertos
  for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Privilegios: nada para anon. authenticated lee y borra; inserta sin fijar
-- created_at ni updated_at (id sí: la web puede generarlo); cambia solo
-- ancla, orden, texto, imagen, ancho y pie (no dueño, tema ni tipo).
revoke all on table public.insertos from anon, authenticated, public;
grant select, delete on table public.insertos to authenticated;
grant insert (id, user_id, tema_id, ancla_pid, orden, tipo, texto, imagen_path, ancho, pie)
  on table public.insertos to authenticated;
grant update (ancla_pid, orden, texto, imagen_path, ancho, pie)
  on table public.insertos to authenticated;
grant all on table public.insertos to service_role;


-- -----------------------------------------------------------------------------
-- 2. ediciones_truco
-- -----------------------------------------------------------------------------

create table if not exists public.ediciones_truco (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tema_id    integer not null references public.temas (id) on delete cascade,
  clave      text not null,
  titulo     text not null,
  emoji      text,
  contenido  text not null,
  updated_at timestamptz not null default now(),
  constraint ediciones_truco_pkey
    primary key (user_id, tema_id, clave),
  -- clave="truco:<10 hex>[-n]" (claveDeTruco en scripts/lib/mdx-tema.mjs).
  constraint ediciones_truco_clave_formato
    check (clave ~ '^truco:[0-9a-f]{10}(-[0-9]+)?$' and char_length(clave) <= 24),
  constraint ediciones_truco_titulo_max_len
    check (char_length(titulo) <= 200),
  constraint ediciones_truco_emoji_max_len
    check (emoji is null or char_length(emoji) between 1 and 16),
  constraint ediciones_truco_contenido_max_len
    check (char_length(contenido) <= 5000)
);

comment on table public.ediciones_truco is
  'Versión de la usuaria de cada <Truco> (mnemotecnia), por su clave. Borrar la fila = restaurar el original.';

-- La clave primaria (user_id, tema_id, clave) ya sirve para leer por usuaria y tema.
create index if not exists ediciones_truco_tema_idx on public.ediciones_truco (tema_id);

drop trigger if exists ediciones_truco_updated_at on public.ediciones_truco;
create trigger ediciones_truco_updated_at
  before insert or update on public.ediciones_truco
  for each row execute function public.personalizacion_updated_at();

-- Máximo 300 por usuaria y tema (un tema tiene unas pocas decenas de trucos).
-- Un upsert sobre una fila que ya existe no cuenta como nueva.
create or replace function public.ediciones_truco_limite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('ediciones_truco:' || new.user_id::text || ':' || new.tema_id::text, 0));
  select count(*) into n
    from public.ediciones_truco e
   where e.user_id = new.user_id
     and e.tema_id = new.tema_id
     and e.clave <> new.clave;
  if n >= 300 then
    raise exception 'ediciones_truco: como mucho 300 por tema'
      using errcode = 'check_violation', constraint = 'ediciones_truco_max_por_tema';
  end if;
  return new;
end;
$$;

revoke execute on function public.ediciones_truco_limite() from public, anon, authenticated;

drop trigger if exists ediciones_truco_limite on public.ediciones_truco;
create trigger ediciones_truco_limite
  before insert on public.ediciones_truco
  for each row execute function public.ediciones_truco_limite();

drop trigger if exists ediciones_truco_limite_al_mover on public.ediciones_truco;
create trigger ediciones_truco_limite_al_mover
  before update of user_id, tema_id on public.ediciones_truco
  for each row
  when (old.user_id is distinct from new.user_id or old.tema_id is distinct from new.tema_id)
  execute function public.ediciones_truco_limite();

alter table public.ediciones_truco enable row level security;

drop policy if exists "ediciones_truco_select_propias" on public.ediciones_truco;
create policy "ediciones_truco_select_propias" on public.ediciones_truco
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "ediciones_truco_insert_propias" on public.ediciones_truco;
create policy "ediciones_truco_insert_propias" on public.ediciones_truco
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and public.puede_leer_tema(tema_id)
  );

drop policy if exists "ediciones_truco_update_propias" on public.ediciones_truco;
create policy "ediciones_truco_update_propias" on public.ediciones_truco
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and public.puede_leer_tema(tema_id)
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and public.puede_leer_tema(tema_id)
  );

drop policy if exists "ediciones_truco_delete_propias" on public.ediciones_truco;
create policy "ediciones_truco_delete_propias" on public.ediciones_truco
  for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Privilegios: nada para anon. authenticated lee, inserta y borra; cambia
-- todo salvo el dueño y updated_at. tema_id y clave se pueden "cambiar"
-- porque el upsert de PostgREST (on_conflict=user_id,tema_id,clave) los pone
-- en el SET; RLS y los CHECK siguen valiendo.
revoke all on table public.ediciones_truco from anon, authenticated, public;
grant select, delete on table public.ediciones_truco to authenticated;
grant insert (user_id, tema_id, clave, titulo, emoji, contenido)
  on table public.ediciones_truco to authenticated;
grant update (tema_id, clave, titulo, emoji, contenido)
  on table public.ediciones_truco to authenticated;
grant all on table public.ediciones_truco to service_role;


-- -----------------------------------------------------------------------------
-- 3. repaso_apartados (Taller del repaso)
-- -----------------------------------------------------------------------------

create table if not exists public.repaso_apartados (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tema_id     integer not null references public.temas (id) on delete cascade,
  ancla       text not null,
  titulo      text not null,
  nivel       smallint not null,
  orden       smallint not null default 0,
  estado      text not null default 'pendiente',
  repasado_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint repaso_apartados_user_tema_ancla_key
    unique (user_id, tema_id, ancla),
  -- id del encabezado: slugEncabezado (minúsculas, cifras y guiones, hasta 60)
  -- más -2, -3… si se repite en el tema.
  constraint repaso_apartados_ancla_formato
    check (ancla ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(ancla) <= 80),
  constraint repaso_apartados_titulo_max_len
    check (char_length(titulo) <= 300),
  constraint repaso_apartados_nivel_rango
    check (nivel between 2 and 4),
  constraint repaso_apartados_orden_rango
    check (orden between 0 and 9999),
  constraint repaso_apartados_estado_valores
    check (estado in ('pendiente', 'repasado')),
  constraint repaso_apartados_repasado_coherente
    check ((estado = 'repasado') = (repasado_at is not null))
);

comment on table public.repaso_apartados is
  'Taller del repaso: apartados (encabezados) que cada usuaria marca para repasar. Solo sus filas.';
comment on column public.repaso_apartados.ancla is
  'id del encabezado en el tema (indice[].id del JSON del tema).';

-- La única (user_id, tema_id, ancla) ya sirve para leer por usuaria (y tema).
create index if not exists repaso_apartados_tema_idx on public.repaso_apartados (tema_id);

drop trigger if exists repaso_apartados_updated_at on public.repaso_apartados;
create trigger repaso_apartados_updated_at
  before insert or update on public.repaso_apartados
  for each row execute function public.personalizacion_updated_at();

-- Máximo 2 000 apartados por usuaria (en todos sus temas).
create or replace function public.repaso_apartados_limite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('repaso_apartados:' || new.user_id::text, 0));
  select count(*) into n
    from public.repaso_apartados r
   where r.user_id = new.user_id
     and r.id <> new.id;
  if n >= 2000 then
    raise exception 'repaso_apartados: como mucho 2000 apartados'
      using errcode = 'check_violation', constraint = 'repaso_apartados_max_por_usuaria';
  end if;
  return new;
end;
$$;

revoke execute on function public.repaso_apartados_limite() from public, anon, authenticated;

drop trigger if exists repaso_apartados_limite on public.repaso_apartados;
create trigger repaso_apartados_limite
  before insert on public.repaso_apartados
  for each row execute function public.repaso_apartados_limite();

drop trigger if exists repaso_apartados_limite_al_mover on public.repaso_apartados;
create trigger repaso_apartados_limite_al_mover
  before update of user_id on public.repaso_apartados
  for each row
  when (old.user_id is distinct from new.user_id)
  execute function public.repaso_apartados_limite();

alter table public.repaso_apartados enable row level security;

drop policy if exists "repaso_apartados_select_propias" on public.repaso_apartados;
create policy "repaso_apartados_select_propias" on public.repaso_apartados
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "repaso_apartados_insert_propias" on public.repaso_apartados;
create policy "repaso_apartados_insert_propias" on public.repaso_apartados
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and public.puede_leer_tema(tema_id)
  );

-- Marcar como repasado o volver a pendiente (solo estado y repasado_at, por
-- los permisos de columna). No exige poder leer el tema: es su lista.
drop policy if exists "repaso_apartados_update_propias" on public.repaso_apartados;
create policy "repaso_apartados_update_propias" on public.repaso_apartados
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "repaso_apartados_delete_propias" on public.repaso_apartados;
create policy "repaso_apartados_delete_propias" on public.repaso_apartados
  for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Privilegios: nada para anon. authenticated lee, inserta (sin fijar
-- created_at ni updated_at), cambia solo estado y repasado_at, y borra.
revoke all on table public.repaso_apartados from anon, authenticated, public;
grant select, delete on table public.repaso_apartados to authenticated;
grant insert (id, user_id, tema_id, ancla, titulo, nivel, orden, estado, repasado_at)
  on table public.repaso_apartados to authenticated;
grant update (estado, repasado_at)
  on table public.repaso_apartados to authenticated;
grant all on table public.repaso_apartados to service_role;


-- -----------------------------------------------------------------------------
-- 4. plan_estudio (Planificador)
-- -----------------------------------------------------------------------------

create table if not exists public.plan_estudio (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  oposicion_id uuid not null references public.oposiciones (id) on delete cascade,
  fecha        date not null,
  tema_id      integer,
  texto        text,
  nota         text,
  hecho        boolean not null default false,
  orden        smallint not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- El tema es de la misma oposición (temas_id_oposicion_key, de 0009). Con
  -- tema_id null no se comprueba. Borrar el tema borra la fila.
  constraint plan_estudio_tema_fk
    foreign key (tema_id, oposicion_id) references public.temas (id, oposicion_id) on delete cascade,
  constraint plan_estudio_fecha_rango
    check (fecha between date '2020-01-01' and date '2100-12-31'),
  -- Un tema o un texto (o los dos).
  constraint plan_estudio_tema_o_texto
    check (tema_id is not null or texto is not null),
  constraint plan_estudio_texto_max_len
    check (texto is null or (char_length(texto) <= 200 and btrim(texto) <> '')),
  constraint plan_estudio_nota_max_len
    check (nota is null or char_length(nota) <= 500),
  constraint plan_estudio_orden_rango
    check (orden between 0 and 999)
);

comment on table public.plan_estudio is
  'Planificador: lo que cada usuaria planifica estudiar cada día (un tema de la oposición o un texto libre). Solo sus filas.';

create index if not exists plan_estudio_user_oposicion_fecha_idx on public.plan_estudio (user_id, oposicion_id, fecha);
-- Para los borrados en cascada de temas y oposiciones.
create index if not exists plan_estudio_tema_idx on public.plan_estudio (tema_id) where tema_id is not null;
create index if not exists plan_estudio_oposicion_idx on public.plan_estudio (oposicion_id);

drop trigger if exists plan_estudio_updated_at on public.plan_estudio;
create trigger plan_estudio_updated_at
  before insert or update on public.plan_estudio
  for each row execute function public.personalizacion_updated_at();

-- Máximo 10 000 elementos por usuaria (en todas sus oposiciones).
create or replace function public.plan_estudio_limite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('plan_estudio:' || new.user_id::text, 0));
  select count(*) into n
    from public.plan_estudio p
   where p.user_id = new.user_id
     and p.id <> new.id;
  if n >= 10000 then
    raise exception 'plan_estudio: como mucho 10000 elementos'
      using errcode = 'check_violation', constraint = 'plan_estudio_max_por_usuaria';
  end if;
  return new;
end;
$$;

revoke execute on function public.plan_estudio_limite() from public, anon, authenticated;

drop trigger if exists plan_estudio_limite on public.plan_estudio;
create trigger plan_estudio_limite
  before insert on public.plan_estudio
  for each row execute function public.plan_estudio_limite();

drop trigger if exists plan_estudio_limite_al_mover on public.plan_estudio;
create trigger plan_estudio_limite_al_mover
  before update of user_id on public.plan_estudio
  for each row
  when (old.user_id is distinct from new.user_id)
  execute function public.plan_estudio_limite();

alter table public.plan_estudio enable row level security;

drop policy if exists "plan_estudio_select_propias" on public.plan_estudio;
create policy "plan_estudio_select_propias" on public.plan_estudio
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "plan_estudio_insert_propias" on public.plan_estudio;
create policy "plan_estudio_insert_propias" on public.plan_estudio
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "plan_estudio_update_propias" on public.plan_estudio;
create policy "plan_estudio_update_propias" on public.plan_estudio
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

drop policy if exists "plan_estudio_delete_propias" on public.plan_estudio;
create policy "plan_estudio_delete_propias" on public.plan_estudio
  for delete to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Privilegios: nada para anon. authenticated lee, inserta (sin fijar
-- created_at ni updated_at), cambia todo salvo id, user_id, created_at y
-- updated_at, y borra.
revoke all on table public.plan_estudio from anon, authenticated, public;
grant select, delete on table public.plan_estudio to authenticated;
grant insert (id, user_id, oposicion_id, fecha, tema_id, texto, nota, hecho, orden)
  on table public.plan_estudio to authenticated;
grant update (oposicion_id, fecha, tema_id, texto, nota, hecho, orden)
  on table public.plan_estudio to authenticated;
grant all on table public.plan_estudio to service_role;


-- -----------------------------------------------------------------------------
-- 5. Bucket privado material-personal
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('material-personal', 'material-personal', false, 3145728,
        array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- true si el objeto está en la carpeta de la usuaria con sesión no anónima.
create or replace function public.material_personal_propio(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
     and split_part(p_name, '/', 1) = (select auth.uid())::text;
$$;

-- true si la ruta es <auth.uid()>/<tema_id>/<uuid>.(webp|jpg|png) y la
-- usuaria puede leer ese tema. El CASE asegura que el tema_id es un número
-- antes de convertirlo.
create or replace function public.material_personal_ruta_valida(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when public.material_personal_propio(p_name)
     and p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,9}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$'
    then public.puede_leer_tema(split_part(p_name, '/', 2)::integer)
    else false
  end;
$$;

comment on function public.material_personal_propio(text) is
  'Políticas de material-personal: el objeto está en la carpeta <auth.uid()>/ de una usuaria con sesión no anónima.';
comment on function public.material_personal_ruta_valida(text) is
  'Políticas de material-personal: ruta <auth.uid()>/<tema_id>/<uuid>.(webp|jpg|png) de un tema legible.';

revoke execute on function public.material_personal_propio(text) from public, anon;
revoke execute on function public.material_personal_ruta_valida(text) from public, anon;
grant  execute on function public.material_personal_propio(text) to authenticated, service_role;
grant  execute on function public.material_personal_ruta_valida(text) to authenticated, service_role;

-- Permisivas, solo authenticated.
drop policy if exists "material_personal_lectura" on storage.objects;
create policy "material_personal_lectura" on storage.objects
  for select to authenticated
  using (bucket_id = 'material-personal' and public.material_personal_propio(name));

drop policy if exists "material_personal_subida" on storage.objects;
create policy "material_personal_subida" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'material-personal' and public.material_personal_ruta_valida(name));

drop policy if exists "material_personal_cambio" on storage.objects;
create policy "material_personal_cambio" on storage.objects
  for update to authenticated
  using (bucket_id = 'material-personal' and public.material_personal_propio(name))
  with check (bucket_id = 'material-personal' and public.material_personal_ruta_valida(name));

drop policy if exists "material_personal_borrado" on storage.objects;
create policy "material_personal_borrado" on storage.objects
  for delete to authenticated
  using (bucket_id = 'material-personal' and public.material_personal_propio(name));

-- Barreras restrictivas (AND con todas las permisivas, también con las que se
-- creen a mano). Solo miran este bucket.
drop policy if exists "material_personal_restringe_anon" on storage.objects;
create policy "material_personal_restringe_anon" on storage.objects
  as restrictive
  for all to anon
  using (bucket_id is distinct from 'material-personal')
  with check (bucket_id is distinct from 'material-personal');

drop policy if exists "material_personal_restringe_lectura" on storage.objects;
create policy "material_personal_restringe_lectura" on storage.objects
  as restrictive
  for select to authenticated
  using (bucket_id is distinct from 'material-personal' or public.material_personal_propio(name));

drop policy if exists "material_personal_restringe_insert" on storage.objects;
create policy "material_personal_restringe_insert" on storage.objects
  as restrictive
  for insert to authenticated
  with check (bucket_id is distinct from 'material-personal' or public.material_personal_ruta_valida(name));

drop policy if exists "material_personal_restringe_update" on storage.objects;
create policy "material_personal_restringe_update" on storage.objects
  as restrictive
  for update to authenticated
  using (bucket_id is distinct from 'material-personal' or public.material_personal_propio(name))
  with check (bucket_id is distinct from 'material-personal' or public.material_personal_ruta_valida(name));

drop policy if exists "material_personal_restringe_delete" on storage.objects;
create policy "material_personal_restringe_delete" on storage.objects
  as restrictive
  for delete to authenticated
  using (bucket_id is distinct from 'material-personal' or public.material_personal_propio(name));


-- -----------------------------------------------------------------------------
-- 6. storage.buckets: el bucket no se toca desde el navegador
-- -----------------------------------------------------------------------------

drop policy if exists "material_personal_bucket_sin_update" on storage.buckets;
create policy "material_personal_bucket_sin_update" on storage.buckets
  as restrictive
  for update to anon, authenticated
  using (id is distinct from 'material-personal')
  with check (id is distinct from 'material-personal');

drop policy if exists "material_personal_bucket_sin_delete" on storage.buckets;
create policy "material_personal_bucket_sin_delete" on storage.buckets
  as restrictive
  for delete to anon, authenticated
  using (id is distinct from 'material-personal');
