import { unstable_rethrow } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { isSupabaseConfigured } from '@/lib/supabase/env'
import { withTimeout } from '@/lib/supabase/timeout'
import { TemaCard } from '@/components/tema-card'
import type { Metadata } from 'next'
import type { Tema } from '@/types/database'

export const metadata: Metadata = {
  title: 'Temario — CEIS Murcia Oposiciones',
  description: 'Todos los temas de la oposición al CEIS Murcia, parte general y específica.',
}

/** Lista de temas, o null si Supabase no está configurado, falla o tarda. */
async function getTemas(): Promise<Tema[] | null> {
  if (!isSupabaseConfigured()) return null
  try {
    const supabase = await createSupabaseServerClient()
    const { data, error } = await withTimeout(
      supabase.from('temas').select('*').order('orden', { ascending: true }),
      '[temas] listado'
    )
    if (error) {
      console.error('[temas] Error al cargar el temario:', error)
      return null
    }
    return data
  } catch (error) {
    // Deja pasar los errores internos de Next (p. ej. el de cookies() al prerenderizar).
    unstable_rethrow(error)
    console.error('[temas] Error al cargar el temario:', error)
    return null
  }
}

export default async function TemasPage() {
  const temas = await getTemas()

  if (!temas) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="mb-3 text-2xl font-bold tracking-tight">Temario</h1>
        <p className="text-muted-foreground" role="status">
          Ahora mismo no podemos mostrar el temario. Inténtalo de nuevo en unos minutos.
        </p>
      </div>
    )
  }

  const general = temas.filter((t) => t.parte === 'general')
  const especifica = temas.filter((t) => t.parte === 'especifica')

  return (
    <div className="container mx-auto max-w-5xl px-4 py-12">
      <h1 className="mb-2 text-3xl font-bold tracking-tight">Temario completo</h1>
      <p className="mb-10 text-muted-foreground">
        40 temas organizados según el programa oficial de la oposición al CEIS Murcia.
      </p>

      {/* Parte General */}
      <section aria-labelledby="parte-general-heading" className="mb-12">
        <h2
          id="parte-general-heading"
          className="mb-6 text-xl font-semibold border-b pb-2"
        >
          Parte General
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            ({general.length} temas)
          </span>
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {general.map((tema) => (
            <TemaCard key={tema.id} tema={tema} />
          ))}
        </div>
      </section>

      {/* Parte Específica */}
      <section aria-labelledby="parte-especifica-heading">
        <h2
          id="parte-especifica-heading"
          className="mb-6 text-xl font-semibold border-b pb-2"
        >
          Parte Específica
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            ({especifica.length} temas)
          </span>
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {especifica.map((tema) => (
            <TemaCard key={tema.id} tema={tema} />
          ))}
        </div>
      </section>
    </div>
  )
}
