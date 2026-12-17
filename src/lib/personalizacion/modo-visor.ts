'use client'

import { useLocalStorage } from '@/hooks/use-local-storage'

/**
 * Modo de lectura del visor, recordado en este navegador:
 *  - 'pagina': columna de lectura estrecha y paneles laterales abiertos (como siempre);
 *  - 'amplio': columna mucho más ancha y paneles plegados en cajones.
 * En móvil no cambia nada: la pantalla ya se aprovecha entera.
 */
export type ModoVisor = 'pagina' | 'amplio'

const CLAVE = 'visor-modo'

export function useModoVisor(): [ModoVisor, (modo: ModoVisor) => void] {
  const [valor, set] = useLocalStorage<ModoVisor>(CLAVE, 'pagina')
  return [valor === 'amplio' ? 'amplio' : 'pagina', set]
}
