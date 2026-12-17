'use client'

import { create } from 'zustand'

/**
 * Estado compartido entre el botón de menú (barra superior, layout raíz) y el
 * cajón de secciones (layout de la oposición), que viven en árboles distintos.
 *
 * El cajón se abre «en» una ruta: si la ruta cambia (se ha navegado), deja de
 * contar como abierto sin necesidad de efectos.
 */
interface EstadoCajon {
  abiertoEn: string | null
  abrir: (pathname: string) => void
  cerrar: () => void
}

export const useCajonSecciones = create<EstadoCajon>((set) => ({
  abiertoEn: null,
  abrir: (pathname) => set({ abiertoEn: pathname }),
  cerrar: () => set({ abiertoEn: null }),
}))

/** id del botón de menú: el cajón le devuelve el foco al cerrarse. */
export const ID_BOTON_MENU = 'boton-menu-secciones'
/** id del cajón (aria-controls del botón de menú). */
export const ID_CAJON = 'cajon-secciones'
/** id de la barra de escritorio (aria-controls del botón de plegar). */
export const ID_BARRA = 'barra-secciones'

/** Claves de localStorage: plegada en general y plegada en el visor del tema. */
export const CLAVE_PLEGADA = 'barra-secciones-plegada'
export const CLAVE_PLEGADA_VISOR = 'barra-secciones-plegada-visor'
