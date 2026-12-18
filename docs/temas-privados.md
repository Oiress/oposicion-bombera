# Temas privados en Supabase

La web es estática (GitHub Pages). El navegador habla directamente con Supabase
con la clave publicable (anon), que es pública. No hay servidor propio, así que
**toda la seguridad está en la base de datos**: RLS, privilegios, restricciones
y las políticas del almacén (Storage).

## Cómo funciona

| Pieza | Dónde | Quién la lee |
| --- | --- | --- |
| `oposiciones`, `bloques`, `temas` (títulos oficiales, orden, si está publicado) | tablas de `public` | cualquiera (son públicos) |
| Contenido de cada tema (MDX compilado + índice, **sin preguntas**) | bucket privado `temas-privados`, ruta `<oposicion>/<slug>.json` | solo usuarios con sesión que pueden leer ese tema |
| Test de cada tema (preguntas en HTML) | mismo bucket, ruta `<oposicion>/tests/<slug>.json` | los mismos que el tema |
| `annotations`, `summaries`, `drawings`, `progress` | tablas de `public` | cada usuario, sus filas, y solo en temas que puede leer |
| `test_intentos` (tests hechos: nota, respuestas) | tabla de `public` | cada usuario, sus filas (insertar en modo tema exige poder leer el tema) |
| `insertos`, `ediciones_truco`, `repaso_apartados` (textos e imágenes añadidos, mnemotecnias editadas, Taller del repaso) | tablas de `public` | cada usuario, sus filas (insertar exige poder leer el tema) |
| `plan_estudio` (Planificador) | tabla de `public` | cada usuario, sus filas |
| Imágenes de los insertos | bucket privado `material-personal`, ruta `<user_id>/<tema_id>/<uuid>.(webp\|jpg\|png)` | cada usuario, solo su carpeta |
| Imágenes privadas de la propia web (la ilustración de la portada) | bucket privado `recursos-privados`, p. ej. `portada/futura-bombera.webp` | cualquier cuenta con sesión no anónima |
| `profiles` (`role` free/premium) | tabla de `public` | cada usuario, la suya; nadie puede cambiarla salvo `service_role` |

`public.puede_leer_tema(tema_id)` decide quién lee un tema: tiene que estar
publicado y con `storage_path`, el usuario tiene que haber iniciado sesión y no
ser anónimo, y además el tema es `preview_for_free` o el perfil es `premium`.

Los ficheros fuente (`.mdx`) nunca van al repositorio ni a la web: viven en
la subcarpeta `publicar/<oposicion>/` de la carpeta privada (por defecto
`../temas-web-privado`, junto al repositorio) y
`subir-temas` los compila y los sube.

### Migraciones

| Migración | Qué hace |
| --- | --- |
| 0001, 0002 | Tablas iniciales (perfiles, temas, notas, resúmenes, dibujos, progreso). |
| 0003 | Reservada para la rama de Stripe. **En producción está aplicada a mano** (`stripe_events` y columnas de suscripción en `profiles`); no está en este repositorio. |
| 0004 | Los usuarios no pueden modificar su perfil (quita `own_profile_update`). |
| 0005 | Texto plano y límites de tamaño (CHECK NOT VALID). |
| 0006 | `oposiciones` (consorcio, alicante, aena) y `bloques`; `temas` pasa a ser por oposición (`oposicion_id`, `bloque_id`, `titulo_oficial`, `storage_path`, `content_updated_at`). Los temas existentes pasan al Consorcio; los que no tienen `storage_path` quedan sin publicar. |
| 0007 | Bucket privado `temas-privados`, función `puede_leer_tema` y políticas de Storage: lectura solo del objeto de un tema legible; ninguna escritura salvo `service_role`. |
| 0008 | Datos de estudio: solo filas propias en temas legibles; colores nuevos (`orange`, `cyan`); `progress.aprendido` y `aprendido_at` (lo pone el servidor); claves únicas `(user_id, tema_id)` para los upsert; `own_profile_select`; y **barrido**: RLS activado en todas las tablas de `public`, y las que no tienen políticas quedan solo para `service_role` (por ejemplo `stripe_events`). |
| 0009 | Tests aparte: `temas.tests_storage_path` (`<op>/tests/<slug>.json` o null) y `temas.num_preguntas` (0…500; 0 si y solo si no hay test); las dos políticas de lectura del almacén de 0007 (permisiva y restrictiva) reconocen también `tests_storage_path`, así que el test se lee exactamente cuando se lee su tema; tabla `test_intentos` (ver [Tests](#tests)). |
| 0010 | Personalización: `insertos` (textos e imágenes en cualquier sitio del tema), `ediciones_truco` (versión propia de cada mnemotecnia), `repaso_apartados` (Taller del repaso), `plan_estudio` (Planificador) y bucket privado `material-personal` (imágenes, 3 MiB, webp/jpeg/png, cada usuario en su carpeta). Ver [Personalización](#personalización-del-tema-0010). |
| 0011 | Bucket privado `recursos-privados` (1 MiB, webp/jpeg/png) para imágenes de la web que no pueden ir en el repositorio: lo lee cualquier cuenta con sesión no anónima; nadie sube, cambia ni borra desde el navegador; el bucket no se puede tocar. Ver [Imágenes privadas de la web](#imágenes-privadas-de-la-web-0011). |

Todas son idempotentes: se pueden volver a aplicar sin efectos.

### Modelo de seguridad (suponiendo que cualquiera tiene la clave anon)

- **anon** (sin sesión): lee `oposiciones`, `bloques` y `temas`. Nada más: ni
  perfiles, ni datos de estudio, ni `test_intentos`, ni objetos del bucket
  (temas ni tests), ni `stripe_events`; no puede ejecutar `puede_leer_tema`.
- **authenticated free**: lee su perfil; lee y escribe sus datos de estudio en
  temas `preview_for_free`; descarga solo esos objetos (tema y test); guarda
  y borra sus intentos de test, nunca los cambia. No puede escribir con
  otro `user_id`, ni cambiar su `role` o su suscripción, ni publicar temas, ni
  tocar el bucket.
- **authenticated premium**: lo mismo en todos los temas publicados.
- **Cuentas anónimas** de Supabase: tratadas como sin acceso.
- **service_role** (clave secreta, solo en tu ordenador): todo. Nunca va en la web.
- En Storage hay políticas RESTRICTIVE además de la permisiva: aunque alguien
  añadiera por error una política amplia en `storage.objects`, el bucket
  `temas-privados` sigue cerrado, y en `material-personal` cada usuario sigue
  viendo solo su carpeta. Las barreras de cada bucket solo miran su bucket
  (`bucket_id is distinct from '…'`): no abren ni cierran el otro.
- `insertos`, `ediciones_truco`, `repaso_apartados` y `plan_estudio`: solo
  filas propias con sesión no anónima; `anon`, nada. Ver
  [Personalización](#personalización-del-tema-0010).
- `recursos-privados`: lo lee cualquier cuenta con sesión no anónima; `anon`
  y las sesiones anónimas, nada; solo `service_role` escribe. Sus barreras
  restrictivas solo miran ese bucket.

Probado con PGlite: 78 comprobaciones (anon, free, premium, anónimo y
service_role; objetos del bucket, temas sin publicar, anotaciones de otro
usuario, límites de 0005, Stripe, upserts). La 0009, con 197 más en dos
escenarios (base vacía con 0001…0009, y base como la de producción con
0001…0008 y datos, más 0009): lectura de tests por premium, free, sin sesión
y anónimo; `test_intentos` (filas propias, otro `user_id`, sin update,
límites, sumas, borrado, cascadas) y privilegios. La 0010, con 639 más en
dos escenarios (base vacía con 0001…0010, y base como la de producción con
0001…0009 y datos, más 0010): las cuatro tablas (filas propias, otra usuaria,
tema no legible, anónimos, límites, formatos, cascadas, privilegios por
columna), el bucket `material-personal` (carpetas, rutas, tipos, políticas
amplias a mano) y que `temas-privados` sigue leyéndose igual. La 0011, con
142 más en dos escenarios (base vacía con 0001…0011, y base como la de
producción con 0001…0010 y datos, más 0011): sin sesión no se lee ni se
lista nada, la sesión anónima no lee, una cuenta normal sí, nadie sube,
cambia ni borra (tampoco con políticas amplias creadas a mano), el bucket no
se cambia ni se borra, y las políticas de `temas-privados` y
`material-personal` no cambian.

## Variables (`.env.local`, nunca en git)

| Variable | Para qué |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave secreta `sb_secret_…` o la `service_role` antigua (JWT). Los scripts rechazan la publicable/anon. |
| `SUPABASE_DB_URL` | Cadena de conexión Postgres (Project Settings > Database > Connection string, *Session pooler* o directa). Para `estado-supabase` y `aplicar-migraciones`. |
| `CUENTA_UNICA_EMAIL` | Correo de la cuenta única. |
| `TEMAS_PRIVADOS_DIR` | Opcional. Carpeta de los `.mdx` (por defecto `…\temas-web-privado\publicar`). |
| `TEMAS_WEB_PRIVADO_DIR` | Carpeta privada: copias, `publicar` y `simulacion`. Por defecto `../temas-web-privado`, junto al repositorio. Obligatoria si se trabaja desde una copia de trabajo (git worktree), porque ahí «junto al repositorio» caería dentro de la copia principal. |

Todos los scripts se ejecutan con `node --env-file=.env.local scripts/<script>.mts`,
se niegan a funcionar si falta algo y nunca imprimen claves ni correos completos.

**Sin Docker ni herramientas de Postgres.** Los scripts usan la CLI de Supabase
(`npx supabase@3.7.0`, que se descarga la primera vez) solo en comandos que no
necesitan Docker: `db query --read-only`, `migration repair` y `db push`. Los
demás usan `@supabase/supabase-js`, que ya está en el proyecto.

## Aplicar las migraciones al proyecto real

### Estado de partida en producción (diciembre de 2026)

- Aplicadas **a mano**: 0001, 0002 y la 0003 de Stripe (de `origin/fase-3-stripe`).
- **No** aplicadas: 0004 y 0005 (`own_profile_update` sigue existiendo: hoy un
  usuario podría hacerse premium).
- (Rondas 3 y 4) Si ya se aplicaron 0004…0008 y se subieron los temas, faltan
  la 0009 y la 0010: ver [0009 y 0010 sobre un Supabase en marcha](#0009-y-0010-sobre-un-supabase-en-marcha).
- No hay registro de la CLI (`supabase_migrations` no existe), ni buckets.

`aplicar-migraciones` decide qué falta mirando **los objetos reales** (tablas,
políticas, columnas, bucket), no solo el registro.

### Pasos

1. **Copia de seguridad**
   `node --env-file=.env.local scripts/copia-supabase.mts`
   Deja en `temas-web-privado\copias\<AAAA-MM-DD_HHMM>\`:
   - `tablas/*.json`: todas las filas de todas las tablas de `public`;
   - `auth-usuarios.json`: id, correo, fechas y proveedor de cada cuenta (sin
     hashes de contraseña ni tokens);
   - `storage/…` y `storage-objetos.json`: el contenido de cada bucket;
   - `manifiesto.json`: recuento y si la copia está completa;
   - si `pg_dump` está en el PATH, además `pg_dump-esquema.sql` y `pg_dump-datos.sql`.

   **No cubre** (sin `pg_dump`): esquema, políticas, funciones, triggers,
   configuración de Auth ni contraseñas. El esquema se reconstruye con
   `supabase/migrations`; las cuentas se recrean a mano. El panel de Supabase
   también tiene copias diarias (Database > Backups) en los planes de pago.
   La copia contiene correos y datos de estudio: es privada.
2. **Estado** (solo lee):
   `node --env-file=.env.local scripts/estado-supabase.mts`
   Muestra qué migraciones hay (por objetos y por registro), tablas con filas y
   RLS, políticas, privilegios, bucket y usuarios enmascarados. Avisa si alguna
   tabla de `public` no tiene RLS y si detecta la 0003 de Stripe.
3. **Simulación**:
   `node --env-file=.env.local scripts/aplicar-migraciones.mts`
   Esperado en producción: registrar 0001 y 0002 como ya aplicadas; aplicar
   0004, 0005, 0006, 0007, 0008, 0009, 0010 y 0011 (o solo las que falten). La 0003 de Stripe **no** se registra (no hay
   fichero local; registrarla rompería `db push`).
4. **Aplicar**:
   `node --env-file=.env.local scripts/aplicar-migraciones.mts --aplicar`
   Exige la copia de hoy (o `--sin-copia`). Hace `migration repair --status applied`
   de las ya aplicadas y `db push --include-all`. Al acabar vuelve a leer el
   estado y comprueba que todo está.
5. **Catálogo**: `node --env-file=.env.local scripts/cargar-catalogo.mts` (ver abajo).
6. **Cuenta única**: `node --env-file=.env.local scripts/configurar-cuenta-unica.mts`.
7. **Temas**: `node --env-file=.env.local scripts/subir-temas.mts`.
   **Imágenes privadas de la web** (tras la 0011):
   `node --env-file=.env.local scripts/subir-recursos.mts` (ver abajo).
8. **Auth** (en el panel): Authentication > Sign In / Providers: desactiva
   *Allow new users to sign up* y *Anonymous sign-ins*.

### Riesgos y cómo se cubren

- **Temas antiguos dejan de verse en la web vieja**: 0006 pone `published=false`
  a los temas sin `storage_path` (aún no tienen contenido en el bucket). Se
  vuelven a publicar al subirlos con `subir-temas`.
- **Stripe**: 0004/0005/0008 conviven con la 0003 de Stripe. `stripe_events`
  queda con RLS y solo para `service_role`; los usuarios no pueden cambiar
  `subscription_status` ni ninguna columna de su perfil.
- **Barrido de 0008**: cualquier tabla de `public` sin políticas se cierra a
  `anon` y `authenticated` (aviso `NOTICE` por cada una). Si alguna tabla
  futura debe ser legible, necesita su política.
- **Storage**: los objetos los crea `service_role`; ni `anon` ni
  `authenticated` pueden subir, cambiar ni borrar nada del bucket, ni hacerlo
  público.
- **0005 es NOT VALID**: las filas antiguas que no cumplan los límites se
  conservan; las nuevas sí se validan.
- **0009 y la web publicada**: la web de la ronda 2 solo entiende temas en
  formato 1. En cuanto `subir-temas` sube los temas en formato 2, esa web
  dejaría de mostrarlos: publica la web nueva antes o justo después.
- **Antes de volver a subir los temas**, tras aplicar 0009, todos los temas
  tienen `num_preguntas = 0` y ningún test: la web nueva no ofrece tests
  hasta que se suben.
- Si `db push` falla a mitad, las migraciones anteriores quedan aplicadas y
  registradas. Como todas son idempotentes, basta con corregir y repetir
  `estado-supabase` y `aplicar-migraciones`.

## Catálogo

Los títulos oficiales y su organización están en `supabase/catalogo/<oposicion>.json`
(consorcio 44 temas, alicante 55, aena 14). Formato:

```json
{ "formato": 1,
  "oposicion": { "slug": "consorcio", "nombre": "…", "organismo": "…", "descripcion": "…", "orden": 1, "estado": "activa" },
  "fuente": "…",
  "bloques": [ { "slug": "general", "titulo": "…", "descripcion": "…", "orden": 1,
    "temas": [ { "numero": 1, "slug": "general-01-constitucion", "titulo": "…", "titulo_oficial": "…", "slug_anterior": "…" } ] } ] }
```

`node --env-file=.env.local scripts/cargar-catalogo.mts [--oposicion=consorcio] [--simular]`

- Crea o actualiza oposiciones, bloques y temas. **No borra nada.**
- Busca cada tema por (bloque, número), luego por `slug` y luego por
  `slug_anterior` entre los temas antiguos sin bloque, para **adoptar** la fila
  vieja y conservar sus notas y progreso.
- No toca `published`, `preview_for_free`, `storage_path` ni `content_updated_at`.
  Los temas nuevos entran sin publicar.
- Las filas que ya no están en el catálogo (**sobrantes**; en producción, seis
  temas antiguos del Consorcio) se listan y se **ocultan**:
  `published=false` y `bloque_id=null`. Sin bloque no son parte del temario:
  la web no los lista (`fetchTemario` omite los temas sin bloque).
- `--retirar-sobrantes` las borra de verdad: antes muestra cuántas notas,
  resúmenes, dibujos y progresos arrastraría cada una (se borran en cascada),
  y pide escribir `BORRAR` en una terminal interactiva. También quita su objeto
  del bucket si lo tuviera. Haz antes una copia.

## Subir y actualizar temas

Ficheros: `temas-web-privado\publicar\<oposicion>\<bloque>-<NN>.mdx`, por
ejemplo `publicar\consorcio\general-01.mdx`. Frontmatter obligatorio:

```yaml
---
oposicion: consorcio
bloque: general
numero: 1
titulo: Constitución
titulo_oficial: "La Constitución Española de 1978: …"
actualizado: 2026-12-17
---
```

```
node --env-file=.env.local scripts/subir-temas.mts --simular            # valida y deja los JSON en temas-web-privado\simulacion
node --env-file=.env.local scripts/subir-temas.mts                       # sube todos
node --env-file=.env.local scripts/subir-temas.mts --oposicion=consorcio --tema=general-01
```

Para cada fichero:

1. Valida el frontmatter (coincide con la carpeta y el nombre; avisa si
   `titulo_oficial` difiere del catálogo) y el MDX: nada de `import`/`export`,
   expresiones, imágenes, HTML suelto ni enlaces que no sean http(s), mailto o
   `#`; solo los componentes permitidos (`Epigrafes`, `Normativa`, `Articulo`,
   `Truco`, `OjoExamen`, `Importante`, `Recuerda`, `Esquema`, `Fichas`, `Ficha`,
   `Pasos`, `Repaso`, `Pregunta`, `Explicacion`, `Guion`, `Fuente`, `Cifra`,
   `Concepto`, `Trampa`) con props de texto.
2. Compila con `next-mdx-remote/serialize` 6.0.0 **en modo producción**
   (`jsx`/`jsxs`, no `jsxDEV`), con remark-gfm, remark-math y rehype-katex.
3. Pone `data-pid` estable en `p`, `li`, `h2`–`h4`, `blockquote` y `table`,
   también dentro de componentes: `p-<hash>` del texto normalizado; si el mismo
   texto se repite, `p-<hash>-2`, `-3`… Cambiar un párrafo solo cambia su pid,
   así que las notas del resto siguen en su sitio. Los encabezados llevan `id`.
   Cada `<Truco>` recibe la prop `clave="truco:<10 hex>"`: sha256 de su título
   y su texto normalizados (minúsculas, espacios colapsados; el emoji no
   cuenta), con `-2`, `-3`… si se repite en el tema. Es la clave de
   `ediciones_truco`: si se cambia el título o el texto de un truco en el
   `.mdx`, la versión editada por la usuaria deja de aplicarse a él.
4. **Separa las preguntas**: saca del árbol todas las `<Pregunta>` y el
   encabezado «Ponte a prueba» antes de compilar el tema, así que no llegan
   ni al contenido ni al índice. Lo que haya en esa sección y no sea pregunta
   (por ejemplo `<Fuente>`) se queda al final del tema. Ver [Tests](#tests).
5. Sube al bucket, primero el test y después el tema:
   - `<oposicion>/tests/<slug>.json` (formato 1, ver [Tests](#tests)), si el
     tema tiene preguntas;
   - `<oposicion>/<slug>.json`:
     `{ formato: 2, oposicion, slug, titulo, actualizado, mdx, indice: [{ id, texto, nivel }], preguntas: <número> }`
   y actualiza el tema: `published=true`, `storage_path`, `tests_storage_path`
   (null si no hay preguntas), `num_preguntas` y `content_updated_at`. Si el
   tema se ha quedado sin preguntas, borra su test anterior (y, si cambió la
   ruta, el objeto anterior).

`--simular` no toca Supabase: deja el tema en
`temas-web-privado\simulacion\<oposicion>\<slug>.json` y el test en
`…\simulacion\<oposicion>\tests\<slug>.json` (`--salida=<carpeta>` para
otra, siempre fuera del repositorio).

Para actualizar un tema, edita el `.mdx` y vuelve a subirlo: se sobrescriben
el tema y su test. Para despublicarlo, pon `published=false` en el panel
(Table editor > temas): deja de leerse el tema y también su test.

### Imágenes privadas de la web (0011)

Algunas imágenes de la propia web no pueden ir en el repositorio (es público)
ni en `public/`: por ejemplo la ilustración del planificador que la portada
enseña, en lugar del emblema, a quien ha iniciado sesión. Viven en la carpeta
privada y se suben al bucket privado `recursos-privados`:

| Carpeta privada | Bucket |
| --- | --- |
| `temas-web-privado\portada\futura-bombera.webp` (900 × 1273, WebP sin metadatos) | `recursos-privados/portada/futura-bombera.webp` |

```
node --env-file=.env.local scripts/subir-recursos.mts --simular   # comprueba sin conectarse
node --env-file=.env.local scripts/subir-recursos.mts             # sube (sobrescribe)
```

- Comprueba que cada imagen existe, que su contenido es del tipo de su
  extensión (WebP, JPEG o PNG) y que no pasa de 1 MiB (el límite del bucket).
- Sube con la clave de servidor, `upsert`, su `content-type` y
  `cache-control: max-age=3600`. Nunca imprime claves ni correos.
- `--simular` no lee las variables de Supabase ni se conecta.
- Desde una copia de trabajo (git worktree) hay que definir
  `TEMAS_WEB_PRIVADO_DIR`.

La web (`src/lib/recursos-privados.ts`) pide una URL firmada de una hora
solo si hay sesión de una cuenta no anónima y la guarda solo en memoria
(nunca en `localStorage` ni `sessionStorage`); la olvida al cerrar sesión.
Si la imagen no existe o falla la red, la portada se queda con el emblema
sin mostrar errores. Usa `createSignedUrls` con una sola ruta: si el objeto
no existe, la API responde 200 con el error dentro, y el navegador no apunta
un 400 en la consola.

Para cambiar la ilustración, sustituye el fichero de la carpeta privada y
vuelve a ejecutar `subir-recursos`. Para añadir otra imagen, añádela a la
lista `RECURSOS` del script.

## Tests

Las preguntas se escriben dentro del `.mdx`, al final, en la sección
`## Ponte a prueba`, pero **se publican aparte**: el tema se lee sin ellas y la
web las presenta en su apartado de tests. La separación la hace
`scripts/lib/preguntas.mjs` al compilar; los `.mdx` no se tocan.

Forma de cada pregunta en el `.mdx` (dentro solo puede haber `<Explicacion>`):

```mdx
<Pregunta respuesta="c">

¿Enunciado…?

- a) Opción
- b) Opción
- c) Opción
- d) Opción

<Explicacion>

Texto (puede citar letras: «La b) era…»).

</Explicacion>

</Pregunta>
```

JSON de test, `temas-privados/<oposicion>/tests/<slug>.json`:

```json
{
  "formato": 1,
  "oposicion": "consorcio",
  "slug": "general-01-constitucion",
  "titulo": "Constitución española de 1978",
  "bloque": "general",
  "numero": 1,
  "actualizado": "2026-12-17",
  "preguntas": [
    {
      "id": "general-01-constitucion:9f2c4a1b7e",
      "n": 1,
      "enunciado": "<p>¿Enunciado…?</p>",
      "opciones": [
        { "letra": "a", "html": "Opción" },
        { "letra": "b", "html": "Opción con <strong>negrita</strong>" },
        { "letra": "c", "html": "Opción con fórmula <span class=\"katex\">…</span>" },
        { "letra": "d", "html": "Opción" }
      ],
      "respuesta": "c",
      "explicacion": "<p>Por qué es la c) y no las demás…</p>"
    }
  ]
}
```

- **HTML**: unified + remark-parse + remark-gfm + remark-math + remark-rehype
  + rehype-katex + rehype-stringify. remark-rehype va sin `allowDangerousHtml`:
  el HTML crudo de la fuente se descarta. `enunciado` y `explicacion` son
  bloques (con `<p>`); `opciones[].html` va en línea, sin `<p>` y sin «a) ».
  Las fórmulas salen como `<span class="katex">…</span>`: la página que las
  pinte necesita el CSS de KaTeX, como el visor.
- **Orden**: las opciones van siempre a, b, c, d (las explicaciones citan
  letras). El orden de las preguntas sí se puede barajar.
- **id** = `<slug>:` + los 10 primeros hex del sha256 del enunciado en
  markdown normalizado (NFC, minúsculas, espacios colapsados, sin prefijo de
  lista). No depende de la posición: cambiar el orden o añadir preguntas no
  cambia los ids de las demás. Si dos enunciados coinciden dentro del tema, el
  segundo lleva `-2`, el tercero `-3`… Cambiar el texto de un enunciado cambia
  su id (los intentos antiguos de esa pregunta quedan sin pareja).
- **n** = posición en el tema (1…N).
- **Validación** (si falla, el tema no se sube): 4 opciones a–d en orden y no
  vacías; `respuesta` en a–d; enunciado y explicación no vacíos; solo
  `<Explicacion>` dentro de la pregunta; fórmulas que KaTeX entiende. Un tema
  sin preguntas se publica sin test (`tests_storage_path` null,
  `num_preguntas` 0) y avisa.

### test_intentos (0009)

| Columna | Qué |
| --- | --- |
| `id` | `bigint` identity (lo pone la base de datos) |
| `user_id` | `auth.uid()` por defecto; tiene que ser el del usuario. Se borra con la cuenta |
| `oposicion_id` | oposición del intento |
| `modo` | `tema`, `bloque`, `simulacro` o `fallos` |
| `tema_id` | solo y siempre en modo `tema` (de la misma oposición) |
| `bloque_id` | solo y siempre en modo `bloque` (de la misma oposición) |
| `total`, `aciertos`, `errores`, `blancos` | ≥ 0; suman `total`; `total` 1…200 |
| `netas` | `numeric(6,2)`, A − E/3 (entre −200 y 200) |
| `nota` | `numeric(4,2)`, 0…10 |
| `duracion_s` | null o 0…86400 |
| `respuestas` | array (≤ 200, ≤ 64 KiB) de `{"id": "<id pregunta>", "elegida": "a"\|"b"\|"c"\|"d"\|null}`; ninguna otra clave |
| `created_at` | `now()` (lo pone la base de datos) |

RLS: `select`, `insert` y `delete` solo de filas propias con sesión no
anónima; `insert` en modo tema exige `puede_leer_tema(tema_id)`. No hay
`update` (ni política ni privilegio). `anon` no tiene ningún privilegio.
`authenticated` puede insertar todas las columnas salvo `id` y `created_at`.
Índice `(user_id, created_at desc)`. Al borrar un tema o un bloque se borran
sus intentos (como las notas).

### 0009 y 0010 sobre un Supabase en marcha

Orden, con todo lo anterior ya aplicado (0001…0008 y temas subidos). Es el
mismo si solo falta la 0010.

1. **Copia**: `node --env-file=.env.local scripts/copia-supabase.mts`.
2. **Aplicar 0009 y 0010**: `scripts/estado-supabase.mts` (debe decir 0009 y
   0010 «NO»), `scripts/aplicar-migraciones.mts` (simulación: `0009_tests` y
   `0010_personalizacion`) y `scripts/aplicar-migraciones.mts --aplicar`.
   Las tablas nuevas empiezan vacías y la web vieja no las usa: aplicarlas
   antes de publicar la web no rompe nada.
3. **Publicar la web** nueva (GitHub Pages).
4. **Subir los temas**: `scripts/subir-temas.mts --simular` (44 bien, 396
   preguntas y 332 trucos con clave en el Consorcio) y `scripts/subir-temas.mts`.
   Hasta este paso los temas no traen `clave` en los `<Truco>` y la web no
   ofrece editarlos.
5. Comprueba con `estado-supabase`: 0009 y 0010 «sí»; en el almacén, un objeto
   de test por cada tema con preguntas (44 en el Consorcio) y el bucket
   `material-personal` privado.

## Personalización del tema (0010)

Todo se lee y se escribe desde el navegador con la sesión de la usuaria (clave
anon + JWT). En las cuatro tablas: `user_id` es `auth.uid()` por defecto (no
hace falta mandarlo; si se manda, tiene que ser el suyo), `created_at` y
`updated_at` los pone la base de datos (no se pueden escribir) y RLS deja ver,
cambiar y borrar solo las filas propias con sesión no anónima. Borrar una
cuenta o un tema borra en cascada sus filas. Superar un límite o romper un
formato da el error `23514` (check_violation); repetir una clave única,
`23505`; una clave foránea mala, `23503`; escribir una columna sin permiso o
una fila no permitida, `42501`.

### insertos

| Columna | Qué |
| --- | --- |
| `id` | `uuid`, `gen_random_uuid()` (se puede mandar uno generado en el navegador) |
| `user_id`, `tema_id` | dueña y tema; no se pueden cambiar |
| `ancla_pid` | `data-pid` del bloque **después** del cual va: `^p-[0-9a-f]{10}(-[0-9]+)?$` (≤ 24); `null` = al principio del tema |
| `orden` | `smallint` 0…9999 (por defecto 0), para varios en la misma ancla |
| `tipo` | `texto` o `imagen`; no se puede cambiar |
| `texto` | solo y siempre en `texto`: markdown sencillo, 1…20 000 caracteres |
| `imagen_path` | solo y siempre en `imagen`: `<user_id>/<tema_id>/<uuid>.(webp\|jpg\|png)`, en minúsculas, con el `user_id` y el `tema_id` de la fila; único |
| `ancho` | `pequena`, `media` o `completa` (por defecto) |
| `pie` | ≤ 300 o `null` |
| `created_at`, `updated_at` | los pone la base de datos |

Insertar y cambiar exige `puede_leer_tema(tema_id)`; leer y borrar, no.
Se pueden cambiar `ancla_pid`, `orden`, `texto`, `imagen_path`, `ancho` y
`pie`. Máximo 300 por usuaria y tema. Índice `(user_id, tema_id)`. Se crean
con `insert` y se cambian con `update … eq('id', …)` (sin upsert: el upsert
intentaría reescribir `tema_id` y `tipo`).

### ediciones_truco

| Columna | Qué |
| --- | --- |
| `user_id`, `tema_id`, `clave` | clave primaria; `clave` = la prop del `<Truco>`: `^truco:[0-9a-f]{10}(-[0-9]+)?$` (≤ 24) |
| `titulo` | ≤ 200 |
| `emoji` | 1…16 caracteres o `null` |
| `contenido` | markdown sencillo, ≤ 5 000 |
| `updated_at` | lo pone la base de datos |

Se guarda con `upsert({ tema_id, clave, titulo, emoji, contenido }, { onConflict: 'user_id,tema_id,clave' })`
y «Restaurar original» es borrar la fila. Insertar y cambiar exige
`puede_leer_tema`. Máximo 300 por usuaria y tema.

### repaso_apartados (Taller del repaso)

| Columna | Qué |
| --- | --- |
| `id` | `uuid`, `gen_random_uuid()` |
| `user_id`, `tema_id` | dueña y tema |
| `ancla` | `id` del encabezado (`indice[].id` del JSON del tema): `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 80. Comprobado con los 1 035 encabezados de los 44 temas (hasta 60 caracteres y 174 con sufijo `-n`) |
| `titulo` | texto del encabezado al añadirlo, ≤ 300 |
| `nivel` | 2, 3 o 4 |
| `orden` | `smallint` 0…9999 (por defecto 0): posición en el índice del tema |
| `estado` | `pendiente` (por defecto) o `repasado` |
| `repasado_at` | con valor si y solo si `estado = 'repasado'` |
| `created_at`, `updated_at` | los pone la base de datos |

Única `(user_id, tema_id, ancla)` (`repaso_apartados_user_tema_ancla_key`).
Insertar exige `puede_leer_tema`; solo se pueden cambiar `estado` y
`repasado_at` (a la vez: `{ estado: 'repasado', repasado_at: new Date().toISOString() }`
o `{ estado: 'pendiente', repasado_at: null }`). Máximo 2 000 por usuaria. Para
añadir sin error si ya estaba: `upsert(…, { onConflict: 'user_id,tema_id,ancla', ignoreDuplicates: true })`.

### plan_estudio (Planificador)

| Columna | Qué |
| --- | --- |
| `id` | `uuid`, `gen_random_uuid()` |
| `user_id` | dueña |
| `oposicion_id` | `uuid` de `oposiciones` |
| `fecha` | `date` (`AAAA-MM-DD`), entre 2020-01-01 y 2100-12-31 |
| `tema_id` | `null` o un tema **de la misma oposición** (clave foránea compuesta `(tema_id, oposicion_id)` → `temas (id, oposicion_id)`) |
| `texto` | ≤ 200, no en blanco; obligatorio si no hay `tema_id` |
| `nota` | ≤ 500 o `null` |
| `hecho` | `boolean`, por defecto `false` |
| `orden` | `smallint` 0…999 (por defecto 0), dentro del día |
| `created_at`, `updated_at` | los pone la base de datos |

No exige `puede_leer_tema` (el catálogo es público). Se puede cambiar todo
salvo `id`, `user_id`, `created_at` y `updated_at`. Máximo 10 000 por
usuaria. Índice `(user_id, oposicion_id, fecha)`. Borrar el tema o la
oposición borra sus filas.

### Bucket material-personal

Privado; 3 MiB por fichero; solo `image/webp`, `image/jpeg` e `image/png`
(lo comprueba la API de Storage). Cada usuaria con sesión no anónima lee,
cambia y borra solo bajo `<auth.uid()>/`; para subir (y al cambiar o mover),
la ruta tiene que ser exactamente `<auth.uid()>/<tema_id>/<uuid>.(webp|jpg|png)`
de un tema que pueda leer. `anon`, nada. Las imágenes se muestran con URL
firmada (`createSignedUrl`). Al borrar un inserto de imagen hay que borrar
también su fichero; al retirar un tema, `cargar-catalogo --retirar-sobrantes`
borra los ficheros de sus insertos. Borrar una cuenta no borra sus ficheros
(se borran a mano en el panel: Storage > material-personal > carpeta del id).

## Añadir una oposición

1. Añade `supabase/catalogo/<slug>.json` (solo títulos oficiales y estructura;
   nunca contenido).
2. `scripts/cargar-catalogo.mts --oposicion=<slug> --simular` y luego sin `--simular`.
3. Cuando esté lista, cambia `oposiciones.estado` a `activa` en el panel.
4. Sube sus temas a `publicar\<slug>\`.

No hace falta migración: el bucket, las políticas y las tablas valen para todas.

## Cuenta única

La cuenta única se crea a mano en Authentication > Users > Add user (con
*Auto Confirm User*). `configurar-cuenta-unica` busca `CUENTA_UNICA_EMAIL`, crea
su perfil como `premium` si no existe (por ejemplo, si se creó sin el trigger de
0001) o lo actualiza, y lista las demás cuentas enmascaradas sin tocarlas.
`--simular` solo enseña lo que haría.
