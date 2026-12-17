import fs from 'node:fs'
import path from 'node:path'
import { BASE_PATH } from '@/lib/site'
import { OPOSICION_SLUGS, type OposicionSlug } from '@/lib/oposiciones'

/**
 * Logotipos de los cuerpos, en public/logos/<oposicion>.<svg|webp|png>
 * (p. ej. public/logos/aena.svg). Se buscan AL COMPILAR, desde un componente
 * de servidor: la web es estática y así no se pide al navegador un fichero que
 * no existe. Si falta el de una oposición, la tarjeta lleva su icono.
 * Añadir o quitar un logo obliga a volver a compilar. Origen de cada fichero:
 * public/logos/FUENTES.md.
 *
 * Solo para componentes de servidor (usa node:fs).
 */
const EXTENSIONES = ['svg', 'webp', 'png'] as const

/**
 * Placa sobre la que va el logo, en claro y en oscuro (los colores del logo no
 * se tocan):
 * - `clara`: blanca; para logos con letras oscuras.
 * - `oscura`: marino; para logos pensados para fondo oscuro (la palabra «aena»
 *   es blanca y sobre la placa clara no se vería).
 */
export type PlacaLogo = 'clara' | 'oscura'

const PLACA: Record<OposicionSlug, PlacaLogo> = {
  consorcio: 'clara',
  alicante: 'clara',
  aena: 'oscura',
}

export interface LogoOposicion {
  /** URL con el basePath ya puesto. */
  src: string
  placa: PlacaLogo
}

export type LogosOposicion = Partial<Record<OposicionSlug, LogoOposicion>>

export function logosDisponibles(): LogosOposicion {
  const carpeta = path.join(process.cwd(), 'public', 'logos')
  const logos: LogosOposicion = {}
  for (const slug of OPOSICION_SLUGS) {
    const ext = EXTENSIONES.find((e) => fs.existsSync(path.join(carpeta, `${slug}.${e}`)))
    // next/image no añade el basePath a src: va a mano.
    if (ext) logos[slug] = { src: `${BASE_PATH}/logos/${slug}.${ext}`, placa: PLACA[slug] }
  }
  return logos
}
