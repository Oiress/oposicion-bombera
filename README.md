# Oposición Bombera — Temario de estudio

Web de estudio para opositoras a bombera. Al entrar se elige la oposición:

| Oposición | Estado |
| --- | --- |
| Consorcio (CEIS Murcia) | Disponible: es la única con temas |
| Alicante (Consorcio Provincial de Bomberos) | En preparación |
| AENA (bomberas de aeropuerto) | En preparación |

Cada oposición tiene su temario agrupado por bloques. Cada tema se lee en un visor con subrayados de colores, notas por párrafo, dibujo a mano alzada, resumen propio, progreso de lectura y el interruptor «aprendido».

La web es **estática** (solo HTML, CSS y JavaScript) y se publica en **GitHub Pages**. Todo lo dinámico lo hace el navegador directamente contra **Supabase**: la sesión, el temario, los datos del visor y el contenido de los temas.

## Cómo funciona

- **Temario público, contenido privado.** El listado de oposiciones, bloques y temas está en tablas de Supabase de lectura pública. El contenido de cada tema **no está en este repositorio** (que es público): es un JSON en el bucket privado `temas-privados` de Supabase Storage, y solo lo puede descargar una sesión con permiso para ese tema (`puede_leer_tema`).
- **Una sola cuenta.** Hoy no hay registro ni pagos. Existe una única cuenta, creada a mano en Supabase con el registro desactivado y con `profiles.role = 'premium'`. Ver [Puesta en marcha del Supabase real](#puesta-en-marcha-del-supabase-real-en-orden).
- **Datos del visor con RLS.** Subrayados, notas, dibujos, resumen y progreso se leen y guardan directamente en las tablas `annotations`, `drawings`, `summaries` y `progress`. Las políticas RLS de Supabase limitan cada fila a su dueño y a los temas que puede leer.
- **Preparada para crecer.** Con `NEXT_PUBLIC_REGISTRO_ABIERTO=true` la página `/register` muestra el formulario de alta. El control de acceso por rol (`free` / `premium`) ya existe. La versión con servidor de la ronda 1 (API, Server Actions, proxy) sigue en el historial, en la etiqueta git `servidor-ronda-1`, por si la suscripción se monta más adelante en otro alojamiento.

## Stack

- **Next.js 16.5** con exportación estática (`output: 'export'`, `trailingSlash`, `basePath`), App Router en `src/app`.
- **React 19.2** y **TypeScript** (modo estricto).
- **Supabase** solo desde el navegador: `createBrowserClient` de `@supabase/ssr` con PKCE, y `@supabase/supabase-js`.
- **next-mdx-remote 6** (`MDXRemote` en cliente) para pintar los temas, que llegan ya compilados. **KaTeX** para las fórmulas.
- **Tailwind CSS 4** + **shadcn/ui** sobre **@base-ui/react**; iconos de `lucide-react`; avisos con `sonner`.
- **zustand** (estado del visor y de la sesión), **react-hook-form** + **zod**, **next-themes**.

## Puesta en marcha en local

```bash
npm ci
cp .env.example .env.local   # y rellénalo
npm run dev                  # http://localhost:3000
```

Node 24 (`engines` en `package.json`).

En local, `NEXT_PUBLIC_BASE_PATH` se deja vacío y `NEXT_PUBLIC_SITE_URL` vale `http://localhost:3000`. Sin las variables de Supabase la web se ve igual y avisa de que no puede conectar, sin romperse.

### Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compilación estática en `out/` (incluye la comprobación de tipos) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Solo los tipos (`tsc --noEmit`), también de `scripts/` |
| `node --env-file=.env.local scripts/<script>.mts` | Scripts de datos de Supabase: `copia-supabase`, `estado-supabase`, `aplicar-migraciones`, `cargar-catalogo`, `configurar-cuenta-unica`, `subir-temas` y `subir-recursos` (ver [docs/temas-privados.md](docs/temas-privados.md)) |

`next dev` de Next 16.5 reescribe `AGENTS.md` al arrancar; si aparece modificado, descarta el cambio con `git checkout -- AGENTS.md`.

Para ver la compilación tal cual quedará publicada, sirve `out/` con cualquier servidor estático (por ejemplo `npx serve out`). Si compilas con `NEXT_PUBLIC_BASE_PATH=/oposicion-bombera`, sírvela bajo esa subruta: copia `out/` a una carpeta llamada `oposicion-bombera` y sirve la carpeta padre.

## Variables

Todas las `NEXT_PUBLIC_*` se fijan **al compilar** y acaban dentro del JavaScript que descarga cualquiera: solo pueden ser valores públicos.

| Variable | Dónde | Para qué |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | GitHub y `.env.local` | URL del proyecto de Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | GitHub y `.env.local` | Clave **publicable** (`sb_publishable_…`) o la `anon` antigua. Nunca la secreta |
| `NEXT_PUBLIC_SITE_URL` | GitHub y `.env.local` | Raíz pública **sin barra final**, con la subruta. Pages: `https://<usuario>.github.io/oposicion-bombera`. Local: `http://localhost:3000` |
| `NEXT_PUBLIC_BASE_PATH` | GitHub y `.env.local` | Subruta. Pages: `/oposicion-bombera`. Local: vacía |
| `NEXT_PUBLIC_REGISTRO_ABIERTO` | Opcional | `true` abre el registro. Sin definir, registro cerrado |
| `SUPABASE_SERVICE_ROLE_KEY` | **Solo** `.env.local` | Clave **secreta** (`sb_secret_…`) o la `service_role` antigua, para los scripts de datos. Se salta RLS: nunca en GitHub ni en el build |
| `SUPABASE_DB_URL` | **Solo** `.env.local` | Scripts de datos (estado, migraciones, copia). Nunca en GitHub ni en el build |
| `CUENTA_UNICA_EMAIL` | **Solo** `.env.local` | Correo de la cuenta única, para `configurar-cuenta-unica` |
| `TEMAS_PRIVADOS_DIR`, `TEMAS_WEB_PRIVADO_DIR` | Opcional, `.env.local` | Carpetas privadas de los temas, siempre fuera del repositorio. Por defecto, `../temas-web-privado`, junto al repositorio; desde una copia de trabajo (git worktree) hay que definir `TEMAS_WEB_PRIVADO_DIR` |

- **En GitHub**: *Settings → Secrets and variables → Actions → pestaña Variables → New repository variable*. Solo las cuatro `NEXT_PUBLIC_*` de la tabla (y `NEXT_PUBLIC_REGISTRO_ABIERTO` si algún día se abre el registro). Van como **variables** (no como secretos) porque son públicas por diseño: la clave es la **publicable**. No pongas nunca en GitHub, ni como variable ni como secreto, la clave secreta (`sb_secret_…` / `service_role`) ni la cadena de la base de datos: los flujos no las necesitan.
- **En `.env.local`**: copia de `.env.example`; está ignorado por git.

## Publicación en GitHub Pages

El flujo `.github/workflows/pages.yml` publica la web en cada push a `master` (y se puede lanzar a mano desde *Actions*):

1. Descarga el código, instala Node (la versión de `engines`) y ejecuta `npm ci`.
2. Comprueba que existen las cuatro variables del repositorio y compila con ellas (`npm run build` → `out/`).
3. Sube `out/` con `actions/upload-pages-artifact` y lo publica con `actions/deploy-pages`.

Usa permisos mínimos (`contents: read` para compilar; `pages: write` e `id-token: write` solo para publicar) y `concurrency` para que no se pisen dos despliegues.

Una sola vez, en GitHub:

1. *Settings → Pages → Build and deployment → Source*: **GitHub Actions**.
2. Crea las variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` y `NEXT_PUBLIC_BASE_PATH` (tabla de arriba).
3. Haz push a `master` o lanza el flujo *Publicar en GitHub Pages* a mano.

`public/.nojekyll` evita que GitHub procese el sitio con Jekyll (que ignoraría la carpeta `_next/`).

### Mantener Supabase despierto

En el plan gratuito, Supabase pausa el proyecto tras unos 7 días sin actividad, y la web dejaría de poder iniciar sesión y leer temas hasta reactivarlo a mano. El flujo `.github/workflows/mantener-supabase.yml` lo evita:

- **Qué hace**: los lunes y jueves (06:23 UTC) hace una consulta real y pequeña a la tabla pública `oposiciones` con la clave pública (las mismas variables de repositorio que la publicación). No imprime la clave.
- **Si falla**, el flujo falla y GitHub manda un correo al dueño del repositorio: es la señal para mirar Supabase.
- **No caduca**: GitHub desactiva los flujos programados de los repositorios sin actividad durante 60 días; el último paso vuelve a activar este flujo con la API de GitHub, sin commits de relleno.
- **Lanzarlo a mano**: *Actions → Mantener Supabase despierto → Run workflow*.

## Supabase

La base de datos (`supabase/migrations`), el catálogo de temas (`supabase/catalogo`) y los scripts de datos (`scripts/`) se explican con detalle en [docs/temas-privados.md](docs/temas-privados.md): modelo de seguridad, migraciones, riesgos, catálogo y cómo se suben los temas. Los scripts se ejecutan en tu ordenador con `node --env-file=.env.local scripts/<script>.mts`, usan la clave **secreta** (solo en `.env.local`) y nunca imprimen claves ni correos completos.

### Puesta en marcha del Supabase real, en orden

1. **`.env.local`** con `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (secreta), `SUPABASE_DB_URL` y `CUENTA_UNICA_EMAIL` (ver `.env.example`).
2. **Copia de seguridad**: `scripts/copia-supabase.mts`. Queda en `temas-web-privado\copias\`, fuera del repositorio.
3. **Estado** (solo lee): `scripts/estado-supabase.mts`.
4. **Migraciones**: `scripts/aplicar-migraciones.mts` (simulación) y, si cuadra, con `--aplicar`. Aplica 0004 a 0011 y deja registradas 0001 y 0002.
5. **Catálogo**: `scripts/cargar-catalogo.mts --simular` y luego sin `--simular`. Crea las tres oposiciones, sus bloques y temas, adopta las filas antiguas (conserva sus notas) y **oculta** las sobrantes (sin bloque y sin publicar: la web no las lista).
6. **Cuenta única**: créala a mano en *Authentication → Users → Add user → Create new user*, con **Auto Confirm User**, y ejecuta `scripts/configurar-cuenta-unica.mts`, que pone su perfil como `premium` (el navegador no puede cambiar el rol).
7. **Temas**: `scripts/subir-temas.mts --simular` (deja los JSON en `temas-web-privado\simulacion`) y luego sin `--simular` para compilarlos, subirlos al bucket privado y publicarlos. Cada tema sube en dos objetos: el tema sin preguntas y, aparte, su test. Cada `<Truco>` lleva su `clave` para que la usuaria pueda editar la mnemotecnia.
8. **Auth**, en el panel:
   - *Authentication → Sign In / Providers*: desactiva **Allow new users to sign up** y **Anonymous sign-ins**.
   - *Authentication → URL Configuration*: ver [Auth: URLs de vuelta](#auth-urls-de-vuelta).
9. **GitHub**: crea las cuatro variables del repositorio (ver [Variables](#variables)), elige *GitHub Actions* como origen de Pages y haz push a `master`.
10. **Comprueba** que el flujo *Mantener Supabase despierto* pasa (lánzalo a mano la primera vez).

Nunca escribas en el repositorio el correo ni la contraseña de la cuenta, ni la clave secreta.

### Tests aparte (0009) y personalización (0010), sobre un Supabase que ya está en marcha

Si el Supabase real ya tiene 0001 a 0008 y los temas subidos, el orden es **copia → 0009 y 0010 → web → subir-temas**:

1. **Copia**: `scripts/copia-supabase.mts`.
2. **Aplicar 0009 y 0010**: `scripts/estado-supabase.mts`, luego `scripts/aplicar-migraciones.mts` (simulación: debe proponer `0009_tests` y `0010_personalizacion`) y `scripts/aplicar-migraciones.mts --aplicar`.
   - 0009 añade `temas.tests_storage_path` y `temas.num_preguntas`, la lectura de los tests en el almacén y la tabla `test_intentos`.
   - 0010 añade las tablas `insertos`, `ediciones_truco`, `repaso_apartados` y `plan_estudio` y el bucket privado `material-personal` (ver [docs/temas-privados.md](docs/temas-privados.md#personalización-del-tema-0010)).
   Hasta el paso 4 los temas siguen como estaban (con sus preguntas dentro, sin test y sin `clave` en los `<Truco>`).
3. **Publicar la web nueva** (push a `master`): entiende los temas en formato 1 y 2, muestra «sin test» mientras `num_preguntas` valga 0 y no ofrece editar mnemotecnias que aún no tienen `clave`.
4. **Subir los temas otra vez**: `scripts/subir-temas.mts --simular` (44 bien, 396 preguntas y 332 trucos con clave) y luego `scripts/subir-temas.mts`. Cada tema se sobrescribe sin preguntas (formato 2), con la `clave` en cada `<Truco>`, y su test queda en `<oposicion>/tests/<slug>.json`.

**Ojo con la web publicada**: la web de la ronda 2 solo entiende temas en formato 1 y, tras el paso 4, mostraría «formato que esta versión de la web no entiende». Por eso la web nueva se publica antes (paso 3).

### Auth: URLs de vuelta

En *Authentication → URL Configuration*:

- **Site URL**: el mismo valor que `NEXT_PUBLIC_SITE_URL`.
- **Redirect URLs**: añade, para cada entorno, `<SITE_URL>/restablecer-contrasena/**` y `<SITE_URL>/auth/callback/**`. Por ejemplo `https://<usuario>.github.io/oposicion-bombera/restablecer-contrasena/**` y `http://localhost:3000/restablecer-contrasena/**`. Si el destino no está en la lista, Supabase manda a la Site URL y el enlace no sirve.

Recuperar la contraseña se hace entero en el navegador: `/recuperar-contrasena/` pide el correo (`resetPasswordForEmail`, que vuelve a `/restablecer-contrasena/`), y allí se completa el intercambio PKCE y se guarda la contraseña nueva (`updateUser`). El enlace del correo tiene que abrirse **en el mismo navegador** en el que se pidió. Si se prefiere que funcione en cualquier navegador, la plantilla *Reset password* puede usar `{{ .SiteURL }}/restablecer-contrasena/?token_hash={{ .TokenHash }}&type=recovery`.

`/auth/callback/` termina los demás enlaces de correo (por ejemplo, la confirmación de alta cuando se abra el registro) y vuelve a `?next=`, que solo admite rutas del propio sitio.

## Rutas

Todas son páginas estáticas; los datos se piden desde el navegador.

| Ruta | Qué muestra |
| --- | --- |
| `/` | Elegir oposición. Recuerda la última elegida, pero siempre pasa por aquí |
| `/<oposicion>/` | Temario por bloques, con el estado de cada tema (disponible, en preparación, aprendido) y su progreso |
| `/<oposicion>/tema/?t=<slug>` | Visor. Una sola página por oposición: un tema nuevo no obliga a recompilar |
| `/login/` | Correo y contraseña |
| `/recuperar-contrasena/`, `/restablecer-contrasena/` | Recuperación de contraseña |
| `/auth/callback/` | Vuelta de los enlaces de correo |
| `/cuenta/` | Datos de la cuenta (requiere sesión) |
| `/register/` | «Registro cerrado», salvo con `NEXT_PUBLIC_REGISTRO_ABIERTO=true` |

## Contenido de los temas

Cada tema es un JSON en `temas-privados/<oposicion>/<slug>.json` (formato 2) con el MDX ya compilado por `serialize()` de next-mdx-remote 6 (con remark-gfm, remark-math y rehype-katex), un índice y el número de preguntas de su test. **El tema no lleva preguntas**: al compilar, `subir-temas` saca todas las `<Pregunta>` del `.mdx` (y el encabezado «Ponte a prueba») y las guarda aparte, en `temas-privados/<oposicion>/tests/<slug>.json` (formato 1), con el enunciado, las cuatro opciones a–d (siempre en ese orden) y la explicación ya en HTML (fórmulas con KaTeX, sin HTML crudo de la fuente) y un `id` estable por pregunta (`<slug>:<10 hex>`). El test se lee con los mismos permisos que su tema. Los `.mdx` no cambian. Formatos y detalles en [docs/temas-privados.md](docs/temas-privados.md#tests). Cada bloque (párrafo, elemento de lista, título, cita, tabla) lleva un `data-pid` estable: es lo que enlaza subrayados, notas y progreso con el texto. Si un párrafo desaparece en una versión nueva del tema, sus anotaciones simplemente no se pintan.

- Los componentes MDX propios de los temas (`<Truco>`, `<OjoExamen>`, `<Articulo>`…) se registran en un único sitio: `src/components/tema/componentes-extra.ts`.
- Si un tema usa un componente que todavía no existe, el visor muestra el resto del tema con un aviso, en vez de romperse.
- La lista de componentes permitidos y sus props está también en `scripts/lib/mdx-tema.mjs` (la valida `subir-temas`): si se añade uno, hay que tocar los dos sitios.
- **KaTeX**: hay una sola versión (`katex` 0.16, la que pide `rehype-katex` 7). La usa `subir-temas` para convertir las fórmulas a HTML y la web solo importa su CSS (`katex/dist/katex.min.css`); si las dos versiones no coincidieran, las fórmulas se verían mal. `npm audit` avisa de GHSA-238p-pmpm-9mq7 (gravedad baja: con una contaminación de prototipo previa se podrían saltar las restricciones de `trust`), que no afecta aquí: KaTeX solo se ejecuta al compilar los temas propios en tu ordenador, sin la opción `trust`, y en el navegador no se ejecuta su código. Se podrá pasar a 0.19 cuando `rehype-katex` la admita.

## Estructura

```
.
├── .github/workflows/
│   ├── pages.yml                 # Compila y publica en GitHub Pages
│   └── mantener-supabase.yml     # Evita la pausa del plan gratuito
├── public/.nojekyll
├── supabase/migrations/          # Esquema, RLS, almacén privado, tests y personalización (0001–0010)
├── supabase/catalogo/            # Títulos oficiales de cada oposición (sin contenido)
├── scripts/                      # Copia, estado, migraciones, catálogo, cuenta única, subir temas
├── docs/                         # temas-privados.md, futuro-suscripciones.md
└── src/
    ├── app/
    │   ├── page.tsx              # Elegir oposición
    │   ├── [oposicion]/page.tsx  # Temario (generateStaticParams: consorcio, alicante, aena)
    │   ├── [oposicion]/tema/     # Visor (?t=<slug>)
    │   ├── login/, register/, cuenta/
    │   ├── recuperar-contrasena/, restablecer-contrasena/, auth/callback/
    │   └── not-found.tsx, error.tsx, global-error.tsx
    ├── components/
    │   ├── oposiciones/          # Selector de oposición
    │   ├── temario/              # Listado de temas por bloques
    │   ├── tema/                 # Visor: contenido MDX, subrayados, notas, dibujo, índice,
    │   │                         # resumen, progreso, «aprendido»; componentes-extra.ts
    │   ├── nav.tsx, aviso.tsx, theme-toggle.tsx
    │   └── ui/                   # shadcn/ui
    ├── lib/
    │   ├── oposiciones.ts        # Lista fija de las tres oposiciones
    │   ├── temario.ts            # Lectura del temario y del progreso
    │   ├── site.ts               # URL del sitio, basePath, registro abierto
    │   ├── auth/                 # Sesión, enlaces de correo, recuperación, `next` seguro
    │   └── supabase/             # Cliente de navegador y traducción de errores
    ├── store/viewer-store.ts     # Estado del visor por visita (zustand)
    └── types/database.ts         # Tipos de las tablas
```
