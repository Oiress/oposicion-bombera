'use client'

import { PREFIJO_ACTIVO, PREFIJO_EN_CURSO } from '@/lib/tests/en-curso'

/*
 * Datos de estudio que la web guarda en el navegador y que hay que borrar al
 * cerrar sesión: en un ordenador compartido, la siguiente persona no debe ver
 * por dónde iba la anterior.
 *
 * NO se borran:
 * - las preferencias de interfaz (tema claro/oscuro, barras plegadas, modo
 *   página o amplio, última oposición elegida);
 * - el trabajo sin guardar: un test terminado cuyo resultado aún no se ha
 *   podido guardar (`terminado` con valor) se conserva. Va ligado al usuario,
 *   así que con otra cuenta no se ve, y al volver a entrar se puede guardar.
 *   Lo pendiente del visor (progreso, resumen, dibujo) lo envía signOut()
 *   antes de cerrar la sesión.
 *
 * Para un dato nuevo, añade aquí su prefijo.
 */
const PREFIJOS_LOCAL: readonly string[] = [
  PREFIJO_EN_CURSO, // tests a medias (lib/tests/en-curso.ts)
  'repaso-indice:', // taller del repaso (lib/repaso/)
]
const PREFIJOS_SESION: readonly string[] = [
  PREFIJO_ACTIVO, // test activo en la pestaña (lib/tests/en-curso.ts)
  'repaso-indice:',
]

/** `true` si la clave es de un test terminado pendiente de guardar. */
function esResultadoSinGuardar(storage: Storage, clave: string): boolean {
  if (!clave.startsWith(PREFIJO_EN_CURSO)) return false
  try {
    const estado = JSON.parse(storage.getItem(clave) ?? 'null') as { terminado?: unknown } | null
    return typeof estado?.terminado === 'number'
  } catch {
    return false
  }
}

function limpiar(storage: Storage, prefijos: readonly string[]): void {
  // Primero se recogen y luego se borran: borrar cambia los índices.
  const borrar: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const clave = storage.key(i)
    if (!clave || !prefijos.some((p) => clave.startsWith(p))) continue
    if (esResultadoSinGuardar(storage, clave)) continue
    borrar.push(clave)
  }
  for (const clave of borrar) storage.removeItem(clave)
}

/** Borra del navegador los datos de estudio de la sesión (ver arriba). */
export function limpiarDatosLocalesDeEstudio(): void {
  if (typeof window === 'undefined') return
  try {
    limpiar(window.localStorage, PREFIJOS_LOCAL)
  } catch {
    // Sin localStorage no hay nada que borrar.
  }
  try {
    limpiar(window.sessionStorage, PREFIJOS_SESION)
  } catch {
    // Sin sessionStorage tampoco.
  }
}
