-- =============================================================================
-- 0005_texto_plano_y_limites.sql — Notas y resúmenes en texto plano + límites
-- =============================================================================
--
-- QUÉ HACE
--   1. Deshace el escape HTML heredado.
--      Hasta la Ronda 1, las API guardaban annotations.content y
--      summaries.content pasados por escapeHtml():
--        &  -> &amp;    <  -> &lt;    >  -> &gt;    "  -> &quot;    '  -> &#x27;
--      Como el visor volvía a enviar lo que leía, el autoguardado del resumen
--      acumulaba escapes (&amp;amp;quot;…). Ahora se guarda texto plano y React
--      escapa al pintar, así que esas filas se ven con las entidades a la vista.
--      Aquí se decodifican repitiendo pasadas hasta que ninguna fila cambia. En
--      cada pasada &amp; va la ÚLTIMA, para que "&amp;lt;" (un "&lt;" escrito
--      por el usuario y escapado una vez) quede en "&lt;" y no en "<".
--
--      RIESGO (asumido): una fila no puede decir cuántas veces se escapó. Si un
--      usuario escribió literalmente una entidad ("&lt;", "&amp;", "&quot;"…),
--      las pasadas repetidas la convierten también en el carácter ("<", "&",
--      '"'). Es un caso raro en apuntes de oposición y es preferible a dejar
--      todo el texto acumulado con &amp;amp;… Para no repetirlo sobre texto que
--      ya es plano, este paso solo se ejecuta la primera vez: si ya existe la
--      restricción de longitud de la tabla (paso 2), se salta.
--      updated_at no cambia: se desactiva su trigger mientras dura el paso.
--
--   2. Pone en la base de datos los mismos límites que valida la API
--      (VIEWER_LIMITS y los esquemas zod de src/lib/schemas.ts). Con la clave
--      anon y su propio JWT, un usuario puede escribir sus filas directamente
--      por PostgREST (/rest/v1/annotations…) sin pasar por la API; RLS solo
--      comprueba que la fila es suya, no su tamaño.
--        annotations.content         <= 5000 caracteres          (noteMaxChars)
--        annotations.paragraph_id    1..64 caracteres
--        annotations.range_start/end 0..1000000 y end > start    (maxRangeOffset)
--        summaries.content           <= 10000 caracteres         (summaryMaxChars)
--        drawings.strokes            array JSON, <= 2000 trazos  (maxStrokes)
--                                    y <= 8 MiB                   (ver abajo)
--        progress.last_paragraph_id  <= 64 caracteres
--      Las restricciones se crean NOT VALID: no se comprueban las filas que ya
--      existen (no falla con datos antiguos), pero sí todo INSERT y UPDATE
--      nuevo. Una fila antigua que se salga de un límite solo se podrá volver a
--      guardar dentro de él, igual que ya exige la API.
--      Para comprobar también las filas antiguas, cuando se hayan revisado:
--        alter table public.annotations validate constraint annotations_content_max_len;
--        (y lo mismo con el resto de nombres de este fichero)
--
--      Tamaño de drawings.strokes: la API limita los puntos (100000 en total) y
--      el cuerpo (4 MiB de JSON). El mayor dibujo que acepta la API ocupa unos
--      6 MB como jsonb (medido con pg_column_size); 8 MiB deja margen y corta
--      los payloads abusivos. El número de puntos por trazo no se puede
--      comprobar en un CHECK sin subconsultas: lo acota el tamaño total.
--
-- Es idempotente: se puede ejecutar varias veces. Las restricciones solo se
-- crean si no existen (no se pierde un VALIDATE hecho después) y el paso 1 solo
-- corre la primera vez.
--
-- ORDEN: después de 0001, 0002 y 0004 (la 0003 es la de Stripe y no le afecta).
--
-- CÓMO APLICARLA
--   - Supabase Studio: SQL Editor -> pegar este fichero -> Run.
--   - CLI: `npx supabase db push` (con el proyecto enlazado: `supabase link`).
--
-- CÓMO COMPROBARLA
--   select conname, convalidated from pg_constraint
--    where conname like any (array['annotations_%', 'summaries_%', 'drawings_%', 'progress_%'])
--      and contype = 'c';
--   select count(*) from public.annotations where content ~ '&(amp|lt|gt|quot|#x27);';
--   select count(*) from public.summaries   where content ~ '&(amp|lt|gt|quot|#x27);';
--   (las dos últimas deberían dar 0 justo después de aplicarla)
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Texto plano: deshacer escapeHtml en notas y resúmenes (solo la primera vez)
-- -----------------------------------------------------------------------------

do $$
declare
  max_passes constant int := 50;  -- cada pasada acorta el texto: basta con creces
  pass int;
  changed bigint;
begin
  -- annotations.content
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.annotations'::regclass
       and conname = 'annotations_content_max_len'
  ) then
    alter table public.annotations disable trigger annotations_set_updated_at;
    pass := 0;
    loop
      pass := pass + 1;
      update public.annotations
         set content = replace(replace(replace(replace(replace(content,
               '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#x27;', ''''), '&amp;', '&')
       where content ~ '&(amp|lt|gt|quot|#x27);';
      get diagnostics changed = row_count;
      raise notice '0005 annotations: pasada %, % filas', pass, changed;
      exit when changed = 0 or pass >= max_passes;
    end loop;
    alter table public.annotations enable trigger annotations_set_updated_at;
  end if;

  -- summaries.content
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.summaries'::regclass
       and conname = 'summaries_content_max_len'
  ) then
    alter table public.summaries disable trigger summaries_set_updated_at;
    pass := 0;
    loop
      pass := pass + 1;
      update public.summaries
         set content = replace(replace(replace(replace(replace(content,
               '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#x27;', ''''), '&amp;', '&')
       where content ~ '&(amp|lt|gt|quot|#x27);';
      get diagnostics changed = row_count;
      raise notice '0005 summaries: pasada %, % filas', pass, changed;
      exit when changed = 0 or pass >= max_passes;
    end loop;
    alter table public.summaries enable trigger summaries_set_updated_at;
  end if;
end
$$;


-- -----------------------------------------------------------------------------
-- 2. Límites en la base de datos (NOT VALID, solo si no existen)
-- -----------------------------------------------------------------------------

do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('public.annotations', 'annotations_content_max_len',
       'content is null or char_length(content) <= 5000'),
      ('public.annotations', 'annotations_paragraph_id_len',
       'char_length(paragraph_id) between 1 and 64'),
      ('public.annotations', 'annotations_range_bounds',
       '(range_start is null or range_start between 0 and 1000000)'
       || ' and (range_end is null or range_end between 0 and 1000000)'
       || ' and (range_start is null or range_end is null or range_end > range_start)'),
      ('public.summaries', 'summaries_content_max_len',
       'char_length(content) <= 10000'),
      ('public.drawings', 'drawings_strokes_limits',
       'case when jsonb_typeof(strokes) = ''array'''
       || ' then jsonb_array_length(strokes) <= 2000 and pg_column_size(strokes) <= 8388608'
       || ' else false end'),
      ('public.progress', 'progress_last_paragraph_id_len',
       'last_paragraph_id is null or char_length(last_paragraph_id) <= 64')
    ) as t(tbl, name, expr)
  loop
    if not exists (
      select 1 from pg_constraint
       where conrelid = c.tbl::regclass and conname = c.name
    ) then
      execute format('alter table %s add constraint %I check (%s) not valid',
                     c.tbl, c.name, c.expr);
    end if;
  end loop;
end
$$;
