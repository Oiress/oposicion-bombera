# CEIS Murcia — Plataforma de Preparación de Oposiciones

Plataforma web de estudio para opositores a bombero/a del Consorcio de Extinción de Incendios y Salvamento de la Región de Murcia (CEIS Murcia). El catálogo tiene 40 temas (Parte General, 15; Parte Específica, 25), de los que hoy hay dos redactados en MDX. Incluye cuentas de usuario, control de acceso por rol (`free` / `premium`), modo oscuro y un visor de temas con subrayados, notas, dibujo a mano alzada, resumen propio y progreso de lectura.

## Stack

- **Next.js 16.2** (App Router en `src/app`, Server Components, Server Actions, Turbopack). El antiguo `middleware.ts` es ahora `src/proxy.ts`.
- **React 19.2** y **TypeScript** (modo estricto).
- **Supabase**: Auth y Postgres a través de `@supabase/ssr` y `@supabase/supabase-js`, con RLS en todas las tablas.
- **Tailwind CSS 4** + **shadcn/ui** sobre **@base-ui/react**; iconos de `lucide-react`; avisos con `sonner`.
- **next-mdx-remote 6**: renderizado del temario (`content/`) en tiempo de ejecución.
- **zustand** para el estado del visor.
- **react-hook-form** + **zod** (`@hookform/resolvers`) para los formularios.
- **next-themes** para el modo oscuro.

## Puesta en marcha

### 1. Dependencias

```bash
npm ci
```

### 2. Proyecto de Supabase

Crea un proyecto en [supabase.com](https://supabase.com) (o usa la CLI en local) y apunta, en *Project Settings → API*:

- Project URL → `NEXT_PUBLIC_SUPABASE_URL`
- clave `anon` (pública) → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- clave `service_role` (secreta, solo servidor) → `SUPABASE_SERVICE_ROLE_KEY`

### 3. Base de datos: migraciones y seed

Aplica **todas** las migraciones de `supabase/migrations/` **en orden** (por su prefijo numérico) y después el seed:

1. `supabase/migrations/0001_init.sql`: `profiles`, `temas`, RLS y el trigger que crea el perfil al registrarse.
2. `supabase/migrations/0002_annotations.sql`: `annotations`, `summaries`, `drawings`, `progress` y sus políticas RLS.
3. `supabase/migrations/0003_stripe.sql`, solo en la rama de Stripe (Fase 3); si tu rama no la tiene, sigue con la 0004.
4. `supabase/migrations/0004_profiles_lockdown.sql`: los usuarios ya no pueden cambiar su propio `role` (solo lectura del perfil) y fija el `search_path` de las funciones.
5. `supabase/migrations/0005_texto_plano_y_limites.sql`: convierte a texto plano las notas y resúmenes que se guardaron escapados como HTML (`&amp;`, `&lt;`, `&quot;`…, a veces varias veces) y añade a `annotations`, `summaries`, `drawings` y `progress` restricciones `CHECK` con los mismos límites que valida la API, para que no se puedan saltar escribiendo directamente con la clave anon. Las restricciones se crean `NOT VALID` (no revisan filas antiguas). Lee la cabecera del fichero: explica el único riesgo (una entidad escrita a mano, como `&lt;`, se convierte en `<`) y cómo validar después las filas antiguas.
6. `supabase/seed.sql`: los 40 temas del catálogo.

El orden importa: cada migración da por hecho lo que crean las anteriores (la 0005, por ejemplo, necesita las tablas y triggers de la 0002). La 0004 y la 0005 son idempotentes: se pueden volver a ejecutar sin efectos.

Puedes pegarlas una a una en el *SQL Editor* del panel de Supabase o, con la CLI enlazada al proyecto, ejecutar `npx supabase db push` (aplica las migraciones pendientes en orden) y luego el seed desde el editor SQL.

### 4. Variables de entorno

```bash
cp .env.example .env.local
```

Rellena `.env.local` (está ignorado por git). `.env.example` explica cada variable:

| Variable | Uso |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto de Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública `anon` |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave `service_role`; solo servidor, nunca con prefijo `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_SITE_URL` | URL pública sin barra final (`http://localhost:3000` en local). Se usa en los enlaces de los correos de Auth y como `metadataBase` |

En producción (`NODE_ENV=production`, es decir, `npm run build` + `npm run start` o un despliegue) `NEXT_PUBLIC_SITE_URL` es **obligatoria** y debe ser la URL pública real (`https://…`): si falta, el registro y la recuperación de contraseña no envían el correo y muestran un error genérico (el motivo queda en los logs). Nunca se deduce de las cabeceras de la petición, porque quien la hace puede falsearlas y llevarse el enlace a su dominio. Solo en desarrollo (`npm run dev`) se usa el origen de la petición como respaldo. Al ser una variable `NEXT_PUBLIC_*`, se fija al compilar: cámbiala y vuelve a compilar.

### 5. Supabase Auth

En *Authentication → URL Configuration*:

- **Site URL**: el mismo valor que `NEXT_PUBLIC_SITE_URL` (p. ej. `https://tu-dominio.es`; en local, `http://localhost:3000`).
- **Redirect URLs**: añade `<SITE_URL>/auth/callback**` para cada entorno (p. ej. `http://localhost:3000/auth/callback**`). El `**` hace falta porque los enlaces llevan `?next=…`. Si el destino no está en la lista, Supabase manda al usuario a la Site URL y el enlace no funciona.

Todos los correos (confirmación de registro, recuperación de contraseña…) vuelven a `/auth/callback`, que admite dos formatos:

- **`?code=…` (PKCE)**: lo que envían las plantillas por defecto (`{{ .ConfirmationURL }}`). El enlace tiene que abrirse en el mismo navegador en el que se hizo el registro o se pidió el cambio de contraseña.
- **`?token_hash=…&type=…`**: funciona en cualquier navegador. Para usarlo, cambia las plantillas en *Authentication → Email Templates*, por ejemplo:
  - Confirm signup: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/temas`
  - Reset password: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/restablecer-contrasena`

Con la confirmación de correo activada (*Authentication → Providers → Email → Confirm email*), el registro muestra «Te hemos enviado un correo…» y la sesión se abre al pulsar el enlace. Si se desactiva, el registro entra directamente.

### 6. Arrancar

```bash
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo (Turbopack) |
| `npm run build` | Compilación de producción (incluye la comprobación de tipos) |
| `npm run start` | Sirve la compilación de producción |
| `npm run lint` | ESLint (`eslint-config-next`) |

Para comprobar solo los tipos: `npx tsc --noEmit`.

## Cuentas y acceso

- Registro, inicio de sesión y cierre de sesión con Server Actions (`src/app/actions/auth.ts`).
- Recuperación de contraseña: `/recuperar-contrasena` envía el correo y `/restablecer-contrasena` guarda la nueva. Solo funciona con la sesión que abre el enlace del correo y durante 15 minutos (el JWT debe traer `amr` con el método `recovery`): una sesión normal no permite cambiar la contraseña sin la actual. Pasado ese tiempo, la página pide un enlace nuevo.
- `/login` y `/register` aceptan `?next=<ruta>` para volver a donde estaba el usuario. Solo se aceptan rutas relativas del propio sitio (`src/app/auth/redirect.ts`); cualquier otra cosa lleva a `/temas`.
- El rol está en `profiles.role` (`free` por defecto). El Tema 1 es gratuito; el resto requiere `premium`.

### Promover una cuenta a premium (solo desarrollo)

1. Regístrate en `/register`.
2. Abre [http://localhost:3000/dev/promote](http://localhost:3000/dev/promote) y pulsa el botón: tu cuenta pasa a `role='premium'`.
3. Recarga `/cuenta` para comprobarlo.

`/api/dev/promote` responde 404 fuera de `NODE_ENV=development`.

## Tipos de la base de datos

- `src/types/database.ts`: tipos que usa la aplicación, escritos a mano a partir de las migraciones (con uniones literales para `role`, `parte`, `type` y `color`). Es la referencia mientras no se regenere el fichero generado.
- `src/types/database.generated.ts`: salida de `supabase gen types`. La versión actual se generó antes de aplicar la 0002 y solo contiene `profiles` y `temas`.

Para regenerarlo (con la CLI enlazada al proyecto) el fichero tiene que quedar en **UTF-8**. En Windows PowerShell 5.1 la redirección `>` escribe UTF-16 y ESLint lo trata como binario, así que usa `cmd` o Git Bash:

```bash
# Git Bash, macOS o Linux
npx supabase gen types typescript --linked --schema public > src/types/database.generated.ts
```

```powershell
# PowerShell: delega la redirección en cmd, que escribe los bytes tal cual
cmd /c "npx supabase gen types typescript --linked --schema public > src\types\database.generated.ts"
```

Después revisa que `src/types/database.ts` sigue coincidiendo con las tablas.

## Estructura

```
.
├── content/temas/general/        # Temario en MDX (01-constitucion, 02-corona)
├── supabase/
│   ├── migrations/               # 0001_init.sql, 0002_annotations.sql…
│   └── seed.sql                  # Catálogo de 40 temas
└── src/
    ├── proxy.ts                  # Refresco de sesión y rutas protegidas (antes middleware)
    ├── app/
    │   ├── layout.tsx            # Layout raíz, metadatos y Open Graph
    │   ├── page.tsx              # Landing
    │   ├── not-found.tsx         # 404
    │   ├── error.tsx, global-error.tsx
    │   ├── actions/auth.ts       # Server Actions de cuentas
    │   ├── auth/
    │   │   ├── callback/route.ts # Vuelta de los correos de Supabase Auth
    │   │   └── *.ts              # Validación de `next`, origen del sitio, mensajes, esquemas
    │   ├── login/, register/     # page.tsx (servidor, metadatos) + formulario cliente
    │   ├── recuperar-contrasena/, restablecer-contrasena/
    │   ├── cuenta/               # Perfil (requiere sesión)
    │   ├── temas/
    │   │   ├── (listado)/        # page.tsx + loading.tsx del listado (el grupo evita que su
    │   │   │                     # loading envuelva al visor y le quite el 404 real)
    │   │   └── [slug]/page.tsx   # Visor del tema (404 real si no existe; esqueleto con <Suspense>)
    │   ├── api/
    │   │   ├── content/[slug]/   # MDX protegido por rol
    │   │   ├── annotations/, summaries/, drawings/, progress/   # Datos del visor
    │   │   └── dev/promote/      # Solo desarrollo
    │   └── dev/promote/          # UI de desarrollo
    ├── components/
    │   ├── nav.tsx, tema-card.tsx, theme-toggle.tsx, paywall-overlay.tsx
    │   ├── tema/                 # Visor: subrayados, notas, dibujo, índice, resumen, progreso
    │   └── ui/                   # Componentes shadcn/ui
    ├── hooks/use-local-storage.ts
    ├── lib/
    │   ├── supabase/             # Clientes de servidor y navegador
    │   ├── schemas.ts            # Esquemas zod
    │   ├── sanitize.ts, rate-limit.ts, paragraph-id.ts, utils.ts
    ├── store/viewer-store.ts     # Estado del visor (zustand)
    └── types/                    # database.ts y database.generated.ts
```

## Fases

- **Fase 1** (hecha): base del proyecto: Next.js + Supabase Auth/Postgres, catálogo de temas, control de acceso `free`/`premium`, modo oscuro y dos temas MDX de muestra.
- **Fase 2** (hecha, en `master`): visor de temas con subrayados, notas, dibujo, resumen y progreso por usuario (migración 0002); tipos de Supabase y páginas de error.
- **Fase 3** (pendiente): suscripción con Stripe (checkout, webhook, portal de cliente, página de precios, migración `0003_stripe.sql`). Está en la rama `fase-3-stripe`, todavía sin integrar en `master`.
