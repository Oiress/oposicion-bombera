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
        Args: { tema_id: number }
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
