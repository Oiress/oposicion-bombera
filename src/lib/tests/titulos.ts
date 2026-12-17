import type { Temario } from '@/lib/temario'
import { SIMULACROS } from './seleccion'
import { MODO_LABEL, type TestIntento } from './tipos'

/** Título de un intento del historial («Tema 3 · …», «Test de bloque · …»…). */
export function tituloIntento(intento: Pick<TestIntento, 'modo' | 'tema_id' | 'bloque_id'>, temario: Temario, oposicion: string): string {
  if (intento.modo === 'tema') {
    const tema = temario.temas.find((t) => t.id === intento.tema_id)
    if (tema) return `Tema ${tema.numero} · ${tema.titulo}`
  }
  if (intento.modo === 'bloque') {
    const bloque = temario.bloques.find((b) => b.id === intento.bloque_id)
    if (bloque) return `Test de bloque · ${bloque.titulo}`
  }
  if (intento.modo === 'simulacro') {
    return SIMULACROS[oposicion as keyof typeof SIMULACROS]?.titulo ?? MODO_LABEL.simulacro
  }
  return MODO_LABEL[intento.modo]
}
