import { z } from 'zod'

export const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'El correo electrónico es obligatorio')
    .email('Introduce un correo electrónico válido'),
  password: z
    .string()
    .min(1, 'La contraseña es obligatoria')
    .min(6, 'La contraseña debe tener al menos 6 caracteres'),
})

export const registerSchema = z
  .object({
    email: z
      .string()
      .min(1, 'El correo electrónico es obligatorio')
      .email('Introduce un correo electrónico válido'),
    password: z
      .string()
      .min(6, 'La contraseña debe tener al menos 6 caracteres'),
    confirmPassword: z.string().min(1, 'Confirma tu contraseña'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  })

export type LoginInput = z.infer<typeof loginSchema>
export type RegisterInput = z.infer<typeof registerSchema>

// ── Visor ──────────────────────────────────────────────────────────────────────

/**
 * Límites de tamaño de lo que se guarda desde el visor. Son amplios para no
 * molestar al uso normal y cortar solo payloads abusivos. El visor los
 * comprueba antes de guardar; la base de datos tiene las mismas restricciones
 * CHECK (supabase/migrations/0005_texto_plano_y_limites.sql), que son las que
 * mandan porque el navegador escribe directamente en las tablas.
 */
export const VIEWER_LIMITS = {
  /** Máx. caracteres de una nota. */
  noteMaxChars: 5000,
  /** Máx. caracteres del resumen de un tema. */
  summaryMaxChars: 10000,
  /** Máx. trazos guardados por tema. */
  maxStrokes: 2000,
  /** Máx. puntos de un trazo. */
  maxPointsPerStroke: 10000,
  /** Máx. puntos sumando todos los trazos de un tema. */
  maxTotalPoints: 100000,
  /** Grosor máximo de un trazo (px). */
  maxStrokeWidth: 100,
  /** Máx. offset de carácter dentro de un párrafo para un subrayado. */
  maxRangeOffset: 1000000,
  /** Máx. caracteres de un id de párrafo (data-pid). */
  maxParagraphIdChars: 64,
  /** Máx. bytes del JSON de los trazos de un tema. */
  maxBodyBytes: 4 * 1024 * 1024,
} as const

/**
 * Slug de tema: minúsculas ASCII, dígitos y guiones, con la forma
 * <bloque>-<NN>-<palabra> (p. ej. general-01-constitucion). Se valida antes
 * de consultar nada con el valor de ?t=.
 */
export const temaSlugSchema = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
