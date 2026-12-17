/**
 * Borradores en el navegador de lo que se está escribiendo (textos añadidos y
 * mnemotecnias). Si falla la red o se cierra la pestaña, lo escrito sigue ahí
 * la próxima vez que se abre el mismo editor. Se borra al guardar o cancelar.
 *
 * La clave lleva el usuario y el tema: un borrador nunca aparece en otra
 * cuenta ni en otro tema.
 */

const PREFIJO = 'borrador:'

function clave(userId: string, temaId: number, editor: string): string {
  return `${PREFIJO}${userId}:${temaId}:${editor}`
}

export function leerBorrador<T>(userId: string, temaId: number, editor: string): T | null {
  try {
    const raw = window.localStorage.getItem(clave(userId, temaId, editor))
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function guardarBorrador(userId: string, temaId: number, editor: string, valor: unknown): void {
  try {
    window.localStorage.setItem(clave(userId, temaId, editor), JSON.stringify(valor))
  } catch {
    // Sin almacenamiento (modo privado estricto, cuota llena): el editor sigue abierto.
  }
}

export function borrarBorrador(userId: string, temaId: number, editor: string): void {
  try {
    window.localStorage.removeItem(clave(userId, temaId, editor))
  } catch {
    // nada
  }
}
