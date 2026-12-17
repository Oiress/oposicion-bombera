import { hasTemaAccess } from '@/lib/access'
import type { RoleState } from '@/lib/auth/session'
import { toDataError, type DataError } from '@/lib/supabase/errors'
import { temaConTest, type TemaResumen, type Temario } from '@/lib/temario'
import { downloadTest, enParalelo } from './descarga'
import type { PreguntaTest, TestTema } from './tipos'

/**
 * Banco de preguntas de un test: los tests descargados de los temas que
 * intervienen y, para cada pregunta, su tema.
 */
export interface Banco {
  preguntas: Map<string, PreguntaTest>
  temaDe: Map<string, TemaResumen>
  tests: { tema: TemaResumen; test: TestTema }[]
  /** Temas con test cuyo test no se ha podido descargar. */
  fallidos: { tema: TemaResumen; error: DataError }[]
}

/** Temas con test que el rol puede leer (si el rol no se sabe, se intenta: decide el almacén). */
export function temasConTestLegibles(temas: TemaResumen[], role: RoleState): TemaResumen[] {
  const r = role === 'premium' || role === 'free' ? role : null
  return temas.filter((t) => temaConTest(t) && (r === null || hasTemaAccess(r, t)))
}

export async function cargarBanco(userId: string, temas: TemaResumen[]): Promise<Banco> {
  const unicos = [...new Map(temas.filter((t) => t.tests_storage_path).map((t) => [t.id, t])).values()]
  type Resultado = { tema: TemaResumen; test: TestTema } | { tema: TemaResumen; error: DataError }
  const resultados = await enParalelo(unicos, async (tema): Promise<Resultado> => {
    try {
      return { tema, test: await downloadTest(userId, tema.tests_storage_path!) }
    } catch (error) {
      return { tema, error: toDataError(error) }
    }
  })
  const banco: Banco = { preguntas: new Map(), temaDe: new Map(), tests: [], fallidos: [] }
  for (const r of resultados) {
    if ('error' in r) {
      banco.fallidos.push(r)
      continue
    }
    banco.tests.push(r)
    for (const p of r.test.preguntas) {
      banco.preguntas.set(p.id, p)
      banco.temaDe.set(p.id, r.tema)
    }
  }
  return banco
}

/** Temas del temario a los que pertenecen unas preguntas (por el slug de su id). */
export function temasDeIds(temario: Temario, ids: Iterable<string>): TemaResumen[] {
  const slugs = new Set<string>()
  for (const id of ids) {
    const i = id.indexOf(':')
    if (i > 0) slugs.add(id.slice(0, i))
  }
  return temario.temas.filter((t) => slugs.has(t.slug))
}

/** Bloque (slug) de cada tema del temario. */
export function bloqueDeTema(temario: Temario): Map<number, { slug: string; id: string; titulo: string }> {
  const out = new Map<number, { slug: string; id: string; titulo: string }>()
  for (const b of temario.bloques) for (const t of b.temas) out.set(t.id, { slug: b.slug, id: b.id, titulo: b.titulo })
  return out
}
