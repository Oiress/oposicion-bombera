import type { Temario } from '@/lib/temario'
import { claveTest, guardarEnCurso, marcarActivo, type TestEnCurso } from './en-curso'
import { hacerTestHref } from './rutas'

/**
 * Deja preparado en el navegador un repaso con unas preguntas concretas (las
 * falladas o en blanco de un intento) y devuelve la dirección del test (y su
 * clave), que lo empieza sin preguntar. El repaso se filtra por el tema o el bloque del
 * intento si lo tiene.
 */
export function prepararRepasoFallos({
  userId,
  oposicion,
  temario,
  temaSlug,
  bloqueSlug,
  ids,
}: {
  userId: string
  oposicion: string
  temario: Temario
  temaSlug: string | null
  bloqueSlug: string | null
  ids: string[]
}): { href: string; clave: string } {
  const tema = temaSlug ? temario.temas.find((t) => t.slug === temaSlug) : undefined
  const bloque = !tema && bloqueSlug ? temario.bloques.find((b) => b.slug === bloqueSlug) : undefined
  const clave = claveTest('fallos', tema?.slug ?? null, bloque?.slug ?? null)
  const estado: TestEnCurso = {
    v: 1,
    userId,
    oposicion,
    clave,
    modo: 'fallos',
    temaSlug: tema?.slug ?? null,
    bloqueSlug: bloque?.slug ?? null,
    titulo: tema ? `Repaso de fallos · ${tema.titulo}` : bloque ? `Repaso de fallos · ${bloque.titulo}` : 'Repaso de fallos',
    ids,
    respuestas: {},
    marcadas: [],
    actual: 0,
    correccion: 'momento',
    inicio: Date.now(),
    limite: null,
    terminado: null,
  }
  guardarEnCurso(estado)
  marcarActivo(userId, oposicion, clave)
  return { href: hacerTestHref(oposicion, { modo: 'fallos', tema: tema?.slug, bloque: bloque?.slug }), clave }
}
