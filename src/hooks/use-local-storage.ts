// Simple hook for persisting UI state (sidebar open/closed) in localStorage.
// NOT for auth or annotation data.
//
// Se apoya en useSyncExternalStore en lugar de useEffect + setState: en el
// servidor y durante la hidratación devuelve `initialValue` (sin desajustes de
// hidratación) y justo después el valor guardado, sin renders en cascada.
// También se sincroniza entre pestañas (evento `storage`) y entre componentes
// de la misma pestaña que usen la misma clave.
'use client'

import { useCallback, useMemo, useSyncExternalStore } from 'react'

const SAME_TAB_EVENT = 'local-storage-change'

// Respaldo en memoria por si localStorage no está disponible (modo privado
// estricto, iframes sin permisos…): así el estado al menos funciona en la sesión.
const memoryFallback = new Map<string, string>()

function readRaw(key: string): string | null {
  if (memoryFallback.has(key)) return memoryFallback.get(key) ?? null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(SAME_TAB_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(SAME_TAB_EVENT, onChange)
  }
}

export function useLocalStorage<T>(key: string, initialValue: T): [T, (v: T) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null
  )

  const value = useMemo<T>(() => {
    if (raw === null) return initialValue
    try {
      return JSON.parse(raw) as T
    } catch {
      return initialValue // ignore parse errors
    }
  }, [raw, initialValue])

  const set = useCallback(
    (v: T) => {
      const serialized = JSON.stringify(v)
      try {
        window.localStorage.setItem(key, serialized)
        memoryFallback.delete(key)
      } catch {
        memoryFallback.set(key, serialized) // ignore storage errors
      }
      window.dispatchEvent(new Event(SAME_TAB_EVENT))
    },
    [key]
  )

  return [value, set]
}
