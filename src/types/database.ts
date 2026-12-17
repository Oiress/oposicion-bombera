import type { Database as GeneratedDatabase } from './database.generated'

// Tipos de la base de datos escritos a mano a partir de las migraciones
// (supabase/migrations/) y del contrato de la ronda 2 (oposiciones, bloques,
// temas en el almacén privado, progress.aprendido…), con el mismo formato que
// genera `supabase gen types typescript`.
//
// database.generated.ts se generó antes de aplicar la 0002 y solo contiene
// `profiles` y `temas`; de él solo se toma __InternalSupabase. Las columnas
// con CHECK (role, parte, type, color) se tipan como uniones literales y
// `drawings.strokes` (jsonb) como Stroke[], que es lo que valida la API.
//
// Todo son alias `type` (no `interface`) a propósito: los alias admiten la
// firma de índice implícita que exige GenericTable de @supabase/postgrest-js
// (Row: Record<string, unknown>); con interfaces el esquema dejaría de
// encajar y todas las consultas devolverían `never`.

// ── Tipos que no son tablas ──────────────────────────────────────────────────

export type Stroke = {
  tool: 'pen' | 'marker' | 'eraser'
  color: string
  width: number
  points: Array<{ x: number; y: number }>
}

/** Entrada del índice de un tema (campo `indice` del JSON del almacén). */
export type TocItem = {
  /** id del encabezado en el contenido (para saltar a él). */
  id: string
  text: string
  /** 2 a 4 (h2…h4). */
  level: number
}

/** profiles.role — check (role in ('free','premium')) */
export type UserRole = 'free' | 'premium'
/** oposiciones.estado */
export type OposicionEstado = 'activa' | 'en_preparacion'
/** test_intentos.modo (0009) */
export type TestModo = 'tema' | 'bloque' | 'simulacro' | 'fallos'
/** Letra de una opción de test. El orden de las opciones nunca se baraja. */
export type LetraOpcion = 'a' | 'b' | 'c' | 'd'
/**
 * Un elemento de test_intentos.respuestas (jsonb): la pregunta (id del JSON de
 * test) y la letra elegida, o null si se dejó en blanco. La base de datos
 * rechaza cualquier otra clave (test_respuestas_validas, 0009).
 */
export type RespuestaIntento = {
  id: string
  elegida: LetraOpcion | null
}
/** insertos.tipo (0010) */
export type InsertoTipo = 'texto' | 'imagen'
/** insertos.ancho (0010): ancho de la imagen en la columna. */
export type InsertoAncho = 'pequena' | 'media' | 'completa'
/** repaso_apartados.estado (0010) */
export type RepasoEstado = 'pendiente' | 'repasado'
/** repaso_apartados.nivel (0010): h2, h3 o h4. */
export type NivelApartado = 2 | 3 | 4
/** annotations.type — check (type in ('note','highlight')) */
export type AnnotationType = 'note' | 'highlight'
/**
 * annotations.color. Los cinco del método de subrayado (azul, verde, amarillo, naranja y
 * cian) más el rosa, que solo se mantiene para datos antiguos.
 */
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'orange' | 'cyan' | 'pink'

// ── Esquema public ───────────────────────────────────────────────────────────

export type Database = {
  __InternalSupabase: GeneratedDatabase['__InternalSupabase']
  public: {
    Tables: {
      // 0001_init.sql
      profiles: {
        Row: {
          id: string
          role: UserRole
          created_at: string | null
        }
        Insert: {
          id: string
          role?: UserRole
          created_at?: string | null
        }
        Update: {
          id?: string
          role?: UserRole
          created_at?: string | null
        }
        // La única FK (id → auth.users) apunta fuera del esquema public.
        Relationships: []
      }
      oposiciones: {
        Row: {
          id: string
          slug: string
          nombre: string
          organismo: string
          descripcion: string | null
          orden: number
          estado: OposicionEstado
        }
        Insert: {
          id?: string
          slug: string
          nombre: string
          organismo: string
          descripcion?: string | null
          orden?: number
          estado?: OposicionEstado
        }
        Update: {
          id?: string
          slug?: string
          nombre?: string
          organismo?: string
          descripcion?: string | null
          orden?: number
          estado?: OposicionEstado
        }
        Relationships: []
      }
      bloques: {
        Row: {
          id: string
          oposicion_id: string
          slug: string
          titulo: string
          descripcion: string | null
          orden: number
        }
        Insert: {
          id?: string
          oposicion_id: string
          slug: string
          titulo: string
          descripcion?: string | null
          orden?: number
        }
        Update: {
          id?: string
          oposicion_id?: string
          slug?: string
          titulo?: string
          descripcion?: string | null
          orden?: number
        }
        Relationships: [
          {
            foreignKeyName: 'bloques_oposicion_id_fkey'
            columns: ['oposicion_id']
            isOneToOne: false
            referencedRelation: 'oposiciones'
            referencedColumns: ['id']
          },
        ]
      }
      temas: {
        Row: {
          id: number
          oposicion_id: string
          bloque_id: string | null
          /** Número dentro del bloque. */
          numero: number
          /** Único por oposición: <bloque>-<NN>-<palabra>. */
          slug: string
          titulo: string
          titulo_oficial: string | null
          /** true cuando ya hay contenido subido al almacén. */
          published: boolean
          preview_for_free: boolean
          /** Ruta del JSON en el almacén `temas-privados`; null sin contenido. */
          storage_path: string | null
          /**
           * Ruta del JSON de test (`<oposicion>/tests/<slug>.json`) en el mismo
           * almacén; null si el tema no tiene preguntas (0009).
           */
          tests_storage_path: string | null
          /** Número de preguntas del test (0…500). 0 ⇔ tests_storage_path null. */
          num_preguntas: number
          content_updated_at: string | null
        }
        Insert: {
          id?: number
          oposicion_id: string
          bloque_id?: string | null
          numero: number
          slug: string
          titulo: string
          titulo_oficial?: string | null
          published?: boolean
          preview_for_free?: boolean
          storage_path?: string | null
          tests_storage_path?: string | null
          num_preguntas?: number
          content_updated_at?: string | null
        }
        Update: {
          id?: number
          oposicion_id?: string
          bloque_id?: string | null
          numero?: number
          slug?: string
          titulo?: string
          titulo_oficial?: string | null
          published?: boolean
          preview_for_free?: boolean
          storage_path?: string | null
          tests_storage_path?: string | null
          num_preguntas?: number
          content_updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'temas_oposicion_id_fkey'
            columns: ['oposicion_id']
            isOneToOne: false
            referencedRelation: 'oposiciones'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'temas_bloque_id_fkey'
            columns: ['bloque_id']
            isOneToOne: false
            referencedRelation: 'bloques'
            referencedColumns: ['id']
          },
        ]
      }
      // 0002_annotations.sql
      annotations: {
        Row: {
          id: string
          user_id: string
          tema_id: number
          paragraph_id: string
          type: AnnotationType
          content: string | null
          color: HighlightColor | null
          range_start: number | null
          range_end: number | null
          created_at: string | null
          updated_at: string | null
        }
        Insert: {
          id?: string
          user_id: string
          tema_id: number
          paragraph_id: string
          type: AnnotationType
          content?: string | null
          color?: HighlightColor | null
          range_start?: number | null
          range_end?: number | null
          created_at?: string | null
          updated_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          tema_id?: number
          paragraph_id?: string
          type?: AnnotationType
          content?: string | null
          color?: HighlightColor | null
          range_start?: number | null
          range_end?: number | null
          created_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'annotations_tema_id_fkey'
            columns: ['tema_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'annotations_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      summaries: {
        Row: {
          user_id: string
          tema_id: number
          content: string
          updated_at: string | null
        }
        Insert: {
          user_id: string
          tema_id: number
          content?: string
          updated_at?: string | null
        }
        Update: {
          user_id?: string
          tema_id?: number
          content?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'summaries_tema_id_fkey'
            columns: ['tema_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'summaries_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      drawings: {
        Row: {
          user_id: string
          tema_id: number
          strokes: Stroke[]
          updated_at: string | null
        }
        Insert: {
          user_id: string
          tema_id: number
          strokes?: Stroke[]
          updated_at?: string | null
        }
        Update: {
          user_id?: string
          tema_id?: number
          strokes?: Stroke[]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'drawings_tema_id_fkey'
            columns: ['tema_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'drawings_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      progress: {
        Row: {
          user_id: string
          tema_id: number
          scroll_percent: number | null
          last_paragraph_id: string | null
          last_visited_at: string | null
          /** La "llama": el tema está aprendido. */
          aprendido: boolean
          aprendido_at: string | null
        }
        Insert: {
          user_id: string
          tema_id: number
          scroll_percent?: number | null
          last_paragraph_id?: string | null
          last_visited_at?: string | null
          aprendido?: boolean
          aprendido_at?: string | null
        }
        Update: {
          user_id?: string
          tema_id?: number
          scroll_percent?: number | null
          last_paragraph_id?: string | null
          last_visited_at?: string | null
          aprendido?: boolean
          aprendido_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'progress_tema_id_fkey'
            columns: ['tema_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'progress_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      // 0009_tests.sql — cada test hecho. RLS: el usuario lee, inserta y borra
      // sus filas; no hay UPDATE. id y created_at los pone la base de datos
      // (authenticated no puede escribirlos).
      test_intentos: {
        Row: {
          id: number
          user_id: string
          oposicion_id: string
          modo: TestModo
          /** Solo (y siempre) en modo 'tema'. */
          tema_id: number | null
          /** Solo (y siempre) en modo 'bloque'. */
          bloque_id: string | null
          /** 1…200. aciertos + errores + blancos = total. */
          total: number
          aciertos: number
          errores: number
          blancos: number
          /** numeric(6,2): A − E/3. */
          netas: number
          /** numeric(4,2): 0…10. */
          nota: number
          /** null o 0…86400. */
          duracion_s: number | null
          /** Hasta 200 elementos y 64 KiB. */
          respuestas: RespuestaIntento[]
          created_at: string
        }
        Insert: {
          /** Por defecto auth.uid(); si se manda, tiene que ser el del usuario. */
          user_id?: string
          oposicion_id: string
          modo: TestModo
          tema_id?: number | null
          bloque_id?: string | null
          total: number
          aciertos: number
          errores: number
          blancos: number
          netas: number
          nota: number
          duracion_s?: number | null
          respuestas: RespuestaIntento[]
        }
        // Sin privilegio UPDATE: cualquier update falla.
        Update: {
          [_ in never]: never
        }
        Relationships: [
          {
            foreignKeyName: 'test_intentos_oposicion_id_fkey'
            columns: ['oposicion_id']
            isOneToOne: false
            referencedRelation: 'oposiciones'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'test_intentos_tema_fk'
            columns: ['tema_id', 'oposicion_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id', 'oposicion_id']
          },
          {
            foreignKeyName: 'test_intentos_bloque_fk'
            columns: ['bloque_id', 'oposicion_id']
            isOneToOne: false
            referencedRelation: 'bloques'
            referencedColumns: ['id', 'oposicion_id']
          },
        ]
      }
      // 0010_personalizacion.sql — textos e imágenes que la usuaria añade en un
      // tema. RLS: solo sus filas (sesión no anónima); insertar y cambiar
      // exige poder leer el tema. created_at y updated_at los pone la base de
      // datos; user_id, tema_id y tipo no se pueden cambiar. Máximo 300 por
      // usuaria y tema.
      insertos: {
        Row: {
          id: string
          user_id: string
          tema_id: number
          /** data-pid del bloque tras el que va: p-<10 hex> o p-<10 hex>-<n>. null = al principio. */
          ancla_pid: string | null
          /** 0…9999: orden entre los que comparten ancla. */
          orden: number
          tipo: InsertoTipo
          /** Solo (y siempre) en tipo 'texto': markdown sencillo, 1…20 000 caracteres. */
          texto: string | null
          /**
           * Solo (y siempre) en tipo 'imagen': ruta en el bucket material-personal,
           * `<user_id>/<tema_id>/<uuid>.(webp|jpg|png)` con el user_id y el tema_id de la fila.
           */
          imagen_path: string | null
          ancho: InsertoAncho
          /** Pie de foto, hasta 300 caracteres. */
          pie: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          /** Opcional: si se manda, un uuid generado en el navegador. */
          id?: string
          /** Por defecto auth.uid(); si se manda, tiene que ser el de la usuaria. */
          user_id?: string
          tema_id: number
          ancla_pid?: string | null
          orden?: number
          tipo: InsertoTipo
          texto?: string | null
          imagen_path?: string | null
          ancho?: InsertoAncho
          pie?: string | null
        }
        // Solo estas columnas tienen privilegio UPDATE.
        Update: {
          ancla_pid?: string | null
          orden?: number
          texto?: string | null
          imagen_path?: string | null
          ancho?: InsertoAncho
          pie?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'insertos_tema_id_fkey'
            columns: ['tema_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id']
          },
        ]
      }
      // 0010 — versión de la usuaria de cada <Truco>. PK (user_id, tema_id,
      // clave): se guarda con upsert on_conflict 'user_id,tema_id,clave' y se
      // restaura el original borrando la fila. Máximo 300 por usuaria y tema.
      ediciones_truco: {
        Row: {
          user_id: string
          tema_id: number
          /** Prop clave del <Truco>: truco:<10 hex> o truco:<10 hex>-<n>. */
          clave: string
          /** Hasta 200 caracteres. */
          titulo: string
          /** 1…16 caracteres, o null. */
          emoji: string | null
          /** Markdown sencillo, hasta 5 000 caracteres. */
          contenido: string
          updated_at: string
        }
        Insert: {
          user_id?: string
          tema_id: number
          clave: string
          titulo: string
          emoji?: string | null
          contenido: string
        }
        Update: {
          tema_id?: number
          clave?: string
          titulo?: string
          emoji?: string | null
          contenido?: string
        }
        Relationships: [
          {
            foreignKeyName: 'ediciones_truco_tema_id_fkey'
            columns: ['tema_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id']
          },
        ]
      }
      // 0010 — Taller del repaso: apartados (encabezados) marcados para
      // repasar. Única (user_id, tema_id, ancla). Insertar exige poder leer el
      // tema; solo se pueden cambiar estado y repasado_at. Máximo 2 000 por
      // usuaria.
      repaso_apartados: {
        Row: {
          id: string
          user_id: string
          tema_id: number
          /** id del encabezado (indice[].id): ^[a-z0-9]+(-[a-z0-9]+)*$, hasta 80. */
          ancla: string
          /** Texto del encabezado al añadirlo, hasta 300. */
          titulo: string
          nivel: NivelApartado
          /** 0…9999: posición en el índice del tema. */
          orden: number
          estado: RepasoEstado
          /** Con valor si y solo si estado = 'repasado'. */
          repasado_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          tema_id: number
          ancla: string
          titulo: string
          nivel: NivelApartado
          orden?: number
          estado?: RepasoEstado
          repasado_at?: string | null
        }
        // Solo estas columnas tienen privilegio UPDATE.
        Update: {
          estado?: RepasoEstado
          repasado_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'repaso_apartados_tema_id_fkey'
            columns: ['tema_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id']
          },
        ]
      }
      // 0010 — Planificador: lo planificado para cada día. Un tema de la
      // misma oposición, un texto libre o los dos. No exige poder leer el
      // tema. Máximo 10 000 por usuaria.
      plan_estudio: {
        Row: {
          id: string
          user_id: string
          oposicion_id: string
          /** AAAA-MM-DD, entre 2020-01-01 y 2100-12-31. */
          fecha: string
          /** Tema de la misma oposición (FK compuesta), o null. */
          tema_id: number | null
          /** Hasta 200 caracteres, no en blanco; obligatorio si no hay tema_id. */
          texto: string | null
          /** Hasta 500 caracteres. */
          nota: string | null
          hecho: boolean
          /** 0…999: orden dentro del día. */
          orden: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          oposicion_id: string
          fecha: string
          tema_id?: number | null
          texto?: string | null
          nota?: string | null
          hecho?: boolean
          orden?: number
        }
        // Todo salvo id, user_id, created_at y updated_at.
        Update: {
          oposicion_id?: string
          fecha?: string
          tema_id?: number | null
          texto?: string | null
          nota?: string | null
          hecho?: boolean
          orden?: number
        }
        Relationships: [
          {
            foreignKeyName: 'plan_estudio_oposicion_id_fkey'
            columns: ['oposicion_id']
            isOneToOne: false
            referencedRelation: 'oposiciones'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'plan_estudio_tema_fk'
            columns: ['tema_id', 'oposicion_id']
            isOneToOne: false
            referencedRelation: 'temas'
            referencedColumns: ['id', 'oposicion_id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    // handle_new_user y set_updated_at son funciones de trigger: no se
    // exponen por PostgREST y `supabase gen types` tampoco las incluye.
    // puede_leer_tema la usan las políticas RLS y del almacén; la web no la
    // llama directamente.
    Functions: {
      puede_leer_tema: {
        Args: { p_tema_id: number }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// ── Alias de filas ───────────────────────────────────────────────────────────

type PublicTables = Database['public']['Tables']

export type Profile = PublicTables['profiles']['Row']
export type Oposicion = PublicTables['oposiciones']['Row']
export type Bloque = PublicTables['bloques']['Row']
export type Tema = PublicTables['temas']['Row']
// En la 0002, annotations.created_at/updated_at son `default now()` sin
// NOT NULL, así que la fila las admite nulas. En la práctica siempre llegan
// rellenas y el visor las usa para ordenar, así que este alias de uso en
// cliente las da por presentes. Si una migración les añade NOT NULL, basta con
// dejar `Annotation = PublicTables['annotations']['Row']`.
export type Annotation = Omit<PublicTables['annotations']['Row'], 'created_at' | 'updated_at'> & {
  created_at: string
  updated_at: string
}
export type Summary = PublicTables['summaries']['Row']
export type Drawing = PublicTables['drawings']['Row']
export type Progress = PublicTables['progress']['Row']
export type TestIntento = PublicTables['test_intentos']['Row']
export type TestIntentoNuevo = PublicTables['test_intentos']['Insert']
export type Inserto = PublicTables['insertos']['Row']
export type InsertoNuevo = PublicTables['insertos']['Insert']
export type InsertoCambio = PublicTables['insertos']['Update']
export type EdicionTruco = PublicTables['ediciones_truco']['Row']
export type EdicionTrucoNueva = PublicTables['ediciones_truco']['Insert']
export type RepasoApartado = PublicTables['repaso_apartados']['Row']
export type RepasoApartadoNuevo = PublicTables['repaso_apartados']['Insert']
export type PlanEstudio = PublicTables['plan_estudio']['Row']
export type PlanEstudioNuevo = PublicTables['plan_estudio']['Insert']
export type PlanEstudioCambio = PublicTables['plan_estudio']['Update']

/** Bucket privado de las imágenes de los insertos (0010). */
export const BUCKET_MATERIAL_PERSONAL = 'material-personal'
/** Formato de insertos.imagen_path y de las rutas del bucket material-personal. */
export const FORMATO_IMAGEN_PATH =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9]{1,9}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$/
