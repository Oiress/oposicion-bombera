# Temas privados en Supabase

La web es estática (GitHub Pages). El navegador habla directamente con Supabase
con la clave publicable (anon), que es pública. No hay servidor propio, así que
**toda la seguridad está en la base de datos**: RLS, privilegios, restricciones
y las políticas del almacén (Storage).

## Cómo funciona

| Pieza | Dónde | Quién la lee |
| --- | --- | --- |
| `oposiciones`, `bloques`, `temas` (títulos oficiales, orden, si está publicado) | tablas de `public` | cualquiera (son públicos) |
| Contenido de cada tema (MDX compilado + índice) | bucket privado `temas-privados`, ruta `<oposicion>/<slug>.json` | solo usuarios con sesión que pueden leer ese tema |
| `annotations`, `summaries`, `drawings`, `progress` | tablas de `public` | cada usuario, sus filas, y solo en temas que puede leer |
| `profiles` (`role` free/premium) | tabla de `public` | cada usuario, la suya; nadie puede cambiarla salvo `service_role` |

`public.puede_leer_tema(tema_id)` decide quién lee un tema: tiene que estar
publicado y con `storage_path`, el usuario tiene que haber iniciado sesión y no
ser anónimo, y además el tema es `preview_for_free` o el perfil es `premium`.

Los ficheros fuente (`.mdx`) nunca van al repositorio ni a la web: viven en
`C:\Users\sergi\Documents\temas-web-privado\publicar\<oposicion>\` y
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

Todas son idempotentes: se pueden volver a aplicar sin efectos.

### Modelo de seguridad (suponiendo que cualquiera tiene la clave anon)

- **anon** (sin sesión): lee `oposiciones`, `bloques` y `temas`. Nada más: ni
  perfiles, ni datos de estudio, ni objetos del bucket, ni `stripe_events`; no
  puede ejecutar `puede_leer_tema`.
- **authenticated free**: lee su perfil; lee y escribe sus datos de estudio en
  temas `preview_for_free`; descarga solo esos objetos. No puede escribir con
  otro `user_id`, ni cambiar su `role` o su suscripción, ni publicar temas, ni
  tocar el bucket.
- **authenticated premium**: lo mismo en todos los temas publicados.
- **Cuentas anónimas** de Supabase: tratadas como sin acceso.
- **service_role** (clave secreta, solo en tu ordenador): todo. Nunca va en la web.
- En Storage hay políticas RESTRICTIVE además de la permisiva: aunque alguien
  añadiera por error una política amplia en `storage.objects`, el bucket
  `temas-privados` sigue cerrado.

Probado con PGlite: 78 comprobaciones (anon, free, premium, anónimo y
service_role; objetos del bucket, temas sin publicar, anotaciones de otro
usuario, límites de 0005, Stripe, upserts).

## Variables (`.env.local`, nunca en git)

| Variable | Para qué |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave secreta `sb_secret_…` o la `service_role` antigua (JWT). Los scripts rechazan la publicable/anon. |
| `SUPABASE_DB_URL` | Cadena de conexión Postgres (Project Settings > Database > Connection string, *Session pooler* o directa). Para `estado-supabase` y `aplicar-migraciones`. |
| `CUENTA_UNICA_EMAIL` | Correo de la cuenta única. |
| `TEMAS_PRIVADOS_DIR` | Opcional. Carpeta de los `.mdx` (por defecto `…\temas-web-privado\publicar`). |
| `TEMAS_WEB_PRIVADO_DIR` | Opcional. Carpeta privada (por defecto `C:\Users\sergi\Documents\temas-web-privado`). |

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
   0004, 0005, 0006, 0007 y 0008. La 0003 de Stripe **no** se registra (no hay
   fichero local; registrarla rompería `db push`).
4. **Aplicar**:
   `node --env-file=.env.local scripts/aplicar-migraciones.mts --aplicar`
   Exige la copia de hoy (o `--sin-copia`). Hace `migration repair --status applied`
   de las ya aplicadas y `db push --include-all`. Al acabar vuelve a leer el
   estado y comprueba que todo está.
5. **Catálogo**: `node --env-file=.env.local scripts/cargar-catalogo.mts` (ver abajo).
6. **Cuenta única**: `node --env-file=.env.local scripts/configurar-cuenta-unica.mts`.
7. **Temas**: `node --env-file=.env.local scripts/subir-temas.mts`.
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
4. Sube al bucket `<oposicion>/<slug>.json`:
   `{ formato: 1, oposicion, slug, titulo, actualizado, mdx, indice: [{ id, texto, nivel }] }`
   y actualiza el tema: `published=true`, `storage_path` y `content_updated_at`.

Para actualizar un tema, edita el `.mdx` y vuelve a subirlo: se sobrescribe.
Para despublicarlo, pon `published=false` en el panel (Table editor > temas).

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
