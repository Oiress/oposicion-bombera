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

// ── Fase 2: esquemas de las API del visor ─────────────────────────────────────

/**
 * Límites de tamaño de lo que se guarda desde el visor. Son amplios para no
 * molestar al uso normal y cortar solo payloads abusivos.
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
  /** Rango admitido para las coordenadas (px); solo descarta valores absurdos. */
  minCoord: -100000,
  maxCoord: 10000000,
  /** Máx. offset de carácter dentro de un párrafo para un subrayado. */
  maxRangeOffset: 1000000,
  /** Máx. bytes del cuerpo JSON aceptado por las rutas del visor. */
  maxBodyBytes: 4 * 1024 * 1024,
} as const

/** Máximo de una columna `int` de Postgres (temas.id es `serial`). */
const PG_INT_MAX = 2147483647

/** id de tema como entero positivo que cabe en un `int` de Postgres. */
export const temaIdSchema = z.number().int().positive().max(PG_INT_MAX)

/**
 * Parámetro de ruta / query `temaId`: solo dígitos, sin signo, sin ceros a la
 * izquierda ni decimales. Devuelve el número ya validado.
 */
export const temaIdParamSchema = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .pipe(temaIdSchema)

/** id de anotación (uuid generado por gen_random_uuid()). */
export const annotationIdSchema = z.uuid()

/**
 * Slug de tema: "<parte>-<resto>" en minúsculas ASCII, dígitos y guiones
 * (p. ej. general-01-constitucion). Excluye ".", "/", "\\", "%" y cualquier otra
 * cosa que pueda servir para salirse de content/temas al construir la ruta.
 */
export const temaSlugSchema = z
  .string()
  .max(100)
  .regex(/^(general|especifica)-[a-z0-9]+(?:-[a-z0-9]+)*$/)

const coordinateSchema = z
  .number()
  .min(VIEWER_LIMITS.minCoord)
  .max(VIEWER_LIMITS.maxCoord)

const rangeOffsetSchema = z.number().int().nonnegative().max(VIEWER_LIMITS.maxRangeOffset)

/** Texto de una nota: no vacío (ni solo espacios) y con el tope de caracteres. */
const noteContentSchema = z
  .string()
  .max(VIEWER_LIMITS.noteMaxChars)
  .refine((s) => s.trim().length > 0, { message: 'La nota no puede estar vacía' })

export const createAnnotationSchema = z.object({
  tema_id: temaIdSchema,
  paragraph_id: z.string().min(1).max(64),
  type: z.enum(['note', 'highlight']),
  content: noteContentSchema.optional(),
  color: z.enum(['yellow', 'green', 'pink', 'blue']).optional(),
  range_start: rangeOffsetSchema.optional(),
  range_end: rangeOffsetSchema.optional(),
}).refine(
  (d) => d.type !== 'highlight' || (d.color !== undefined && d.range_start !== undefined && d.range_end !== undefined && d.range_end > d.range_start),
  { message: 'highlight requires color, range_start, and range_end (end > start)' }
).refine(
  (d) => d.type !== 'note' || (d.content !== undefined && d.content.length > 0),
  { message: 'note requires content' }
)

/** PATCH de una anotación: al menos un campo, y una nota nunca queda vacía. */
export const updateAnnotationSchema = z
  .object({
    content: noteContentSchema.optional(),
    color: z.enum(['yellow', 'green', 'pink', 'blue']).optional(),
  })
  .refine((d) => d.content !== undefined || d.color !== undefined, {
    message: 'Indica al menos un campo que cambiar (content o color)',
  })

export const upsertSummarySchema = z.object({
  content: z.string().max(VIEWER_LIMITS.summaryMaxChars),
})

export const upsertDrawingSchema = z.object({
  strokes: z
    .array(z.object({
      tool: z.enum(['pen', 'marker', 'eraser']),
      color: z.string().max(20),
      width: z.number().positive().max(VIEWER_LIMITS.maxStrokeWidth),
      points: z
        .array(z.object({ x: coordinateSchema, y: coordinateSchema }))
        .max(VIEWER_LIMITS.maxPointsPerStroke),
    }))
    .max(VIEWER_LIMITS.maxStrokes)
    .refine(
      (strokes) =>
        strokes.reduce((total, s) => total + s.points.length, 0) <= VIEWER_LIMITS.maxTotalPoints,
      { message: `too many points in total (max ${VIEWER_LIMITS.maxTotalPoints})` }
    ),
})

export const upsertProgressSchema = z.object({
  scroll_percent: z.number().min(0).max(100),
  last_paragraph_id: z.string().max(64).nullable(),
})

// ── Lectura del cuerpo JSON en las rutas del visor ──────────────────────────────

export type JsonBodyResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; body: { error: string; details?: unknown } }

/**
 * Lee el cuerpo de la petición con un tope de tamaño, lo parsea como JSON y lo
 * valida con `schema`. Los errores devuelven un mensaje genérico en español y,
 * si falla la validación, el detalle de zod (no contiene datos internos).
 */
export async function parseJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  maxBytes: number = VIEWER_LIMITS.maxBodyBytes
): Promise<JsonBodyResult<z.output<S>>> {
  const tooLarge = {
    ok: false as const,
    status: 413 as const,
    body: { error: 'La petición es demasiado grande' },
  }

  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) return tooLarge

  let text: string
  try {
    text = await request.text()
  } catch {
    return { ok: false, status: 400, body: { error: 'No se pudo leer la petición' } }
  }
  // text.length cuenta unidades UTF-16; cada una ocupa al menos 1 byte.
  if (text.length > maxBytes) return tooLarge

  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, status: 400, body: { error: 'JSON no válido' } }
  }

  const parsed = schema.safeParse(json)
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      body: { error: 'Datos no válidos', details: z.flattenError(parsed.error) },
    }
  }
  return { ok: true, data: parsed.data }
}
