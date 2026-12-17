import type { HighlightColor } from '@/types/database'

export type { HighlightColor }

/**
 * Colores de subrayado. Son variables CSS (definidas en app/globals.css para
 * tema claro y oscuro) con transparencia, de modo que los subrayados
 * solapados se mezclan ópticamente.
 */
export const HIGHLIGHT_COLORS: Record<HighlightColor, string> = {
  blue: 'var(--highlight-blue)',
  green: 'var(--highlight-green)',
  yellow: 'var(--highlight-yellow)',
  orange: 'var(--highlight-orange)',
  cyan: 'var(--highlight-cyan)',
  // Solo para subrayados antiguos: ya no se ofrece.
  pink: 'var(--highlight-pink)',
}

/**
 * Colores que se ofrecen, en el orden del método de subrayado de cinco colores. El rosa no está:
 * se sigue pintando en los subrayados antiguos, que se pueden cambiar a otro.
 */
export const HIGHLIGHT_COLOR_ORDER: readonly HighlightColor[] = [
  'blue',
  'green',
  'yellow',
  'orange',
  'cyan',
]

export const HIGHLIGHT_COLOR_LABELS: Record<HighlightColor, string> = {
  blue: 'azul',
  green: 'verde',
  yellow: 'amarillo',
  orange: 'naranja',
  cyan: 'cian',
  pink: 'rosa',
}

/** Para qué sirve cada color (se ve al pasar el ratón). */
export const HIGHLIGHT_COLOR_MEANINGS: Record<HighlightColor, string> = {
  blue: 'Estructura y artículos',
  green: 'Concepto',
  yellow: 'Literal',
  orange: 'Enumeraciones',
  cyan: 'Cifras',
  pink: 'Color antiguo',
}

/** Texto del botón de un color: «Azul: estructura y artículos». */
export function highlightColorTitle(color: HighlightColor): string {
  const label = HIGHLIGHT_COLOR_LABELS[color]
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${HIGHLIGHT_COLOR_MEANINGS[color].toLowerCase()}`
}

export function isHighlightColor(value: unknown): value is HighlightColor {
  return typeof value === 'string' && value in HIGHLIGHT_COLORS
}
