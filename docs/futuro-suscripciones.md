# Abrir el registro y las suscripciones (más adelante)

Hoy la web tiene una sola cuenta (la cuenta única), creada a mano, sin registro ni
pagos. La base de datos ya está preparada para más usuarios: RLS por usuario,
`profiles.role` (free/premium) que solo cambia `service_role`, y
`temas.preview_for_free` para los temas de muestra. Esto es lo que falta.

## 1. Alojamiento con uso comercial

GitHub Pages no permite sitios con fines comerciales (venta de suscripciones).
Antes de cobrar hay que mover la web estática a un alojamiento que lo permita,
por ejemplo Cloudflare Pages, Netlify o Vercel (plan que admita uso
comercial). La web es la misma exportación estática:

- ajustar `NEXT_PUBLIC_BASE_PATH` (vacío si va en la raíz de un dominio);
- añadir el dominio nuevo en Supabase > Authentication > URL Configuration
  (Site URL y Redirect URLs);
- quitar o dejar el flujo de GitHub Pages (`.github/workflows/pages.yml`).

## 2. Registro

- Supabase > Authentication > Sign In / Providers: activar *Allow new users to
  sign up* y la confirmación de correo. Mantener desactivados los inicios de
  sesión anónimos (`puede_leer_tema` ya los trata como sin acceso).
- Configurar un SMTP propio (Authentication > Emails): el de Supabase tiene un
  límite muy bajo de correos por hora.
- `NEXT_PUBLIC_REGISTRO_ABIERTO=true` en la publicación para que la web muestre
  `/register`.
- El trigger de 0001 crea el perfil como `free` al registrarse. Comprobar con
  `scripts/estado-supabase.mts` que el trigger existe.
- Activar CAPTCHA en Auth (Attack Protection) si aparecen registros falsos.

## 3. Cobros con Stripe en Edge Functions de Supabase

La web es estática: el checkout, el portal y el webhook no pueden ir en rutas
de Next.js. Van como Edge Functions de Supabase (Deno), con los secretos
(`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`) en
`supabase secrets set`, nunca en la web.

Punto de partida: la rama remota `origin/fase-3-stripe`
(`src/app/api/stripe/{checkout,portal,webhook}/route.ts`, `src/lib/stripe/server.ts`
y `supabase/migrations/0003_stripe.sql`). La 0003 **ya está aplicada a mano en
producción** (tabla `stripe_events` y columnas de suscripción en `profiles`);
hay que añadir su fichero al repositorio con el mismo contenido y registrarla
con `supabase migration repair 0003 --status applied` antes del siguiente
`db push`. La 0008 ya deja `stripe_events` cerrada a usuarios (solo
`service_role`).

Funciones:

- `checkout` (con JWT del usuario): crea o reutiliza el cliente de Stripe del
  perfil y abre una sesión de Checkout con `metadata.user_id`.
- `portal` (con JWT): abre el portal de cliente para cancelar o cambiar el pago.
- `webhook` (sin JWT, `--no-verify-jwt`; verifica la firma de Stripe con el
  cuerpo crudo): actualiza `profiles` con la clave de servicio.

### Fallos conocidos de la rama que hay que corregir

1. **El webhook registra el evento antes de procesarlo y pierde los
   reintentos.** Inserta en `stripe_events` y después procesa; si el proceso
   falla, Stripe reintenta pero el evento ya consta como visto y se salta.
   Corregir: registrar el evento solo después de procesarlo bien (o guardar un
   estado `procesando/hecho` y reprocesar los que no estén `hecho`), y
   responder 500 si algo falla para que Stripe reintente.
2. **No comprueba los errores de la base de datos.** Los `update` de
   `profiles` ignoran `error`; un fallo deja al usuario sin premium y el
   webhook responde 200. Comprobar cada resultado y responder 500 si falla.
   Comprobar también que el `update` afecta a una fila.
3. **Permite suscripciones duplicadas.** El checkout abre una sesión nueva
   aunque el usuario ya tenga una suscripción activa. Antes de crear la sesión,
   comprobar `subscription_status` en el perfil y las suscripciones activas del
   cliente en Stripe; si ya tiene una, mandarlo al portal.
4. **`past_due` pasa a free al momento.** Solo `active` y `trialing` dan
   premium, así que un pago que falla y Stripe reintenta quita el acceso al
   instante. Dar un margen: mantener premium en `past_due` hasta
   `subscription_period_end` más unos días (o hasta que Stripe la pase a
   `unpaid`/`canceled`).

Además: procesar los eventos por orden de fecha (`event.created`) o releer la
suscripción desde Stripe en cada evento, porque llegan desordenados; y no
fiarse de `metadata.user_id` sin comprobar que el cliente coincide con el del
perfil.

## 4. Cómo encajan `role` y `preview_for_free`

- `profiles.role` es lo único que decide el acceso de pago: `premium` lee todos
  los temas publicados; `free`, solo los `preview_for_free`. Lo escribe solo
  `service_role` (el webhook o `configurar-cuenta-unica`); 0004 impide que un
  usuario lo cambie.
- `temas.preview_for_free` marca los temas de muestra, legibles por cualquier
  cuenta con sesión (nunca sin sesión: el bucket es privado).
- Todo pasa por `public.puede_leer_tema(tema_id)`: la usan las políticas del
  bucket y las de notas, resúmenes, dibujos y progreso. Si cambia el modelo
  (por ejemplo, suscripción por oposición), se cambia esa función y nada más.
- Al bajar a `free`, el usuario conserva sus datos de estudio pero no puede
  leerlos ni escribirlos en temas que ya no puede leer; vuelven si se
  suscribe otra vez.
- La cuenta única seguirá en `premium` puesta a mano; el webhook solo debe
  tocar perfiles con `stripe_customer_id`, para no degradarla.
