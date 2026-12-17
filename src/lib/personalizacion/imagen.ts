/**
 * Reduce una imagen en el navegador antes de subirla: lado mayor ≤ 1600 px y
 * WebP a calidad 0,85 (JPEG si el navegador no sabe codificar WebP). Respeta
 * la orientación de las fotos del móvil (EXIF) y no sube nunca el original.
 */

import { DataError } from '@/lib/supabase/errors'
import { LIMITES } from './tipos'

export interface ImagenReducida {
  blob: Blob
  ancho: number
  alto: number
}

const NO_SE_LEE = 'No se ha podido leer la imagen. Prueba con una foto o captura en JPEG, PNG o WebP.'

async function decodificar(file: Blob): Promise<{ fuente: CanvasImageSource; ancho: number; alto: number; cerrar: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { fuente: bmp, ancho: bmp.width, alto: bmp.height, cerrar: () => bmp.close() }
    } catch {
      // Algunos navegadores no aceptan opciones o el formato: se prueba con <img>.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { fuente: img, ancho: img.naturalWidth, alto: img.naturalHeight, cerrar: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new DataError(NO_SE_LEE, 'invalid')
  }
}

function aBlob(canvas: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, tipo, calidad))
}

export async function reducirImagen(file: Blob): Promise<ImagenReducida> {
  if (!file.type.startsWith('image/')) throw new DataError('Eso no es una imagen.', 'invalid')
  if (file.size > LIMITES.imagenOriginalMaxBytes) {
    throw new DataError('La imagen es demasiado grande (máximo 40 MB).', 'too_large')
  }
  const { fuente, ancho, alto, cerrar } = await decodificar(file)
  try {
    if (!ancho || !alto) throw new DataError(NO_SE_LEE, 'invalid')
    const escala = Math.min(1, LIMITES.imagenLadoMax / Math.max(ancho, alto))
    const w = Math.max(1, Math.round(ancho * escala))
    const h = Math.max(1, Math.round(alto * escala))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new DataError(NO_SE_LEE, 'invalid')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(fuente, 0, 0, w, h)

    let blob = await aBlob(canvas, 'image/webp', LIMITES.imagenCalidad)
    // Sin WebP el navegador devuelve PNG: entonces mejor JPEG (fondo blanco).
    if (!blob || blob.type !== 'image/webp') {
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      blob = await aBlob(canvas, 'image/jpeg', LIMITES.imagenCalidad)
    }
    if (!blob) throw new DataError(NO_SE_LEE, 'invalid')
    if (blob.size > LIMITES.imagenMaxBytes) {
      blob = await aBlob(canvas, blob.type, 0.6)
      if (!blob || blob.size > LIMITES.imagenMaxBytes) {
        throw new DataError('La imagen ocupa demasiado incluso reducida (máximo 3 MB).', 'too_large')
      }
    }
    return { blob, ancho: w, alto: h }
  } finally {
    cerrar()
  }
}

/** Primera imagen de un portapapeles o de lo que se arrastra. */
export function imagenDe(items: DataTransfer | null): File | null {
  if (!items) return null
  for (const file of Array.from(items.files ?? [])) {
    if (file.type.startsWith('image/')) return file
  }
  for (const item of Array.from(items.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  return null
}
