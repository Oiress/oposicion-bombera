/**
 * Trazados de la llama propia de la web (dibujo original, caja de 24 × 24).
 * Los usan el emblema, el estado de cada tema y las viñetas (en globals.css
 * van los mismos trazados como imagen).
 */
export const LLAMA_EXTERIOR =
  'M12 1.5c.7 3.4 2.9 5.3 4.7 7.4 1.6 1.9 2.8 4 2.8 6.5a7.5 7.5 0 0 1-15 0c0-2.8 1.4-5 3.2-6.6.1 1.7.9 3 2.2 3.6C9.6 8.5 10.4 4.7 12 1.5z'

export const LLAMA_INTERIOR =
  'M12.2 11c.4 1.8 1.4 2.8 2.3 3.9.7.9 1.1 1.8 1.1 2.9a3.6 3.6 0 0 1-7.2 0c0-1.4.7-2.5 1.6-3.3.1.8.5 1.4 1.1 1.7-.1-2 .3-3.6 1.1-5.2z'

/** Degradado de fuego de los títulos (de arriba abajo). */
export const FUEGO_STOPS = [
  { offset: '0%', color: '#e0381b' },
  { offset: '55%', color: '#f77f00' },
  { offset: '100%', color: '#fcbf49' },
] as const
