/**
 * Colores de subrayado. Son variables CSS (definidas en app/globals.css para
 * tema claro y oscuro) con transparencia, de modo que los subrayados
 * solapados se mezclan ópticamente.
 */
export const HIGHLIGHT_COLORS = {
  yellow: 'var(--highlight-yellow)',
  green: 'var(--highlight-green)',
  pink: 'var(--highlight-pink)',
  blue: 'var(--highlight-blue)',
} as const

export type HighlightColor = keyof typeof HIGHLIGHT_COLORS

export const HIGHLIGHT_COLOR_ORDER: readonly HighlightColor[] = ['yellow', 'green', 'pink', 'blue']

export const HIGHLIGHT_COLOR_LABELS: Record<HighlightColor, string> = {
  yellow: 'amarillo',
  green: 'verde',
  pink: 'rosa',
  blue: 'azul',
}
