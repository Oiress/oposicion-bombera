'use client'

import { useEffect, useState } from 'react'
import { downloadTemaContent } from '@/components/tema/tema-content'

/**
 * Índices de los temas que tienen apartados en el taller, para saber si cada
 * apartado sigue en su tema (si cambia el texto de un encabezado, cambia su
 * id). El índice va dentro del JSON del tema, así que se descarga el tema una
 * vez y se guardan solo sus entradas en el navegador, ligadas a la fecha de
 * actualización del contenido: hasta que el tema cambie no se vuelve a pedir.
 */

export interface TemaParaIndice {
  id: number
  storage_path: string | null
  content_updated_at: string | null
}

/** id → texto de cada encabezado del tema. */
export type IndiceTema = Map<string, string>

const PREFIJO = 'repaso-indice:'

interface Guardado {
  v: string | null
  e: Array<[string, string]>
}

function leerGuardado(tema: TemaParaIndice): IndiceTema | null {
  try {
    const raw = window.localStorage.getItem(PREFIJO + tema.id)
    if (!raw) return null
    const g = JSON.parse(raw) as Guardado
    if (g.v !== tema.content_updated_at || !Array.isArray(g.e)) return null
    return new Map(g.e)
  } catch {
    return null
  }
}

function guardar(tema: TemaParaIndice, indice: IndiceTema) {
  try {
    const g: Guardado = { v: tema.content_updated_at, e: [...indice] }
    window.localStorage.setItem(PREFIJO + tema.id, JSON.stringify(g))
  } catch {
    // Sin localStorage se vuelve a pedir la próxima vez; no pasa nada.
  }
}

/** Descargas ya hechas o en curso en esta pestaña (clave: tema y versión). */
const enMemoria = new Map<string, Promise<IndiceTema | null>>()

function cargarIndice(tema: TemaParaIndice): Promise<IndiceTema | null> {
  const clave = `${tema.id}|${tema.content_updated_at ?? ''}`
  const previa = enMemoria.get(clave)
  if (previa) return previa
  const guardado = leerGuardado(tema)
  const promesa: Promise<IndiceTema | null> = guardado
    ? Promise.resolve(guardado)
    : tema.storage_path
      ? downloadTemaContent(tema.storage_path).then(
          (contenido) => {
            const indice: IndiceTema = new Map(contenido.indice.map((e) => [e.id, e.text]))
            guardar(tema, indice)
            return indice
          },
          () => {
            enMemoria.delete(clave)
            return null
          },
        )
      : Promise.resolve(null)
  enMemoria.set(clave, promesa)
  return promesa
}

/**
 * Índice de cada tema de `temas` (se piden de uno en uno, sin prisa). Un tema
 * sin entrada en el mapa aún no se sabe o no se ha podido comprobar: en ese
 * caso se da el apartado por bueno.
 */
export function useIndicesTemas(temas: TemaParaIndice[]): Map<number, IndiceTema> {
  const clave = JSON.stringify(temas.map((t) => [t.id, t.content_updated_at, t.storage_path]))
  const [indices, setIndices] = useState<Map<number, IndiceTema>>(() => new Map())

  useEffect(() => {
    let cancelado = false
    const lista = (JSON.parse(clave) as Array<[number, string | null, string | null]>).map(
      ([id, content_updated_at, storage_path]): TemaParaIndice => ({ id, content_updated_at, storage_path }),
    )
    async function recorrer() {
      for (const tema of lista) {
        const indice = await cargarIndice(tema)
        if (cancelado) return
        if (indice) setIndices((previo) => new Map(previo).set(tema.id, indice))
      }
    }
    void recorrer()
    return () => {
      cancelado = true
    }
  }, [clave])

  return indices
}

function normalizarTexto(s: string): string {
  return s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Dónde enlazar un apartado: su ancla si sigue en el tema; si cambió el id
 * pero hay un encabezado con el mismo texto, ese; si no, null (no está).
 * undefined: aún no se sabe.
 */
export function resolverAncla(
  indice: IndiceTema | undefined,
  ancla: string,
  titulo: string,
): string | null | undefined {
  if (!indice) return undefined
  if (indice.has(ancla)) return ancla
  const buscado = normalizarTexto(titulo)
  for (const [id, texto] of indice) {
    if (normalizarTexto(texto) === buscado) return id
  }
  return null
}
