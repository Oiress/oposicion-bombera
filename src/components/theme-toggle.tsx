'use client'

import { useSyncExternalStore } from 'react'
import { useTheme } from 'next-themes'
import { Moon, Sun } from 'lucide-react'
import { Button } from './ui/button'

const subscribe = () => () => {}

/** false en el servidor y durante la hidratación; true después, ya en el cliente. */
function useIsClient() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const isClient = useIsClient()

  // El tema real solo se conoce en el cliente: hasta entonces, un botón neutro
  // para que el HTML del servidor y el de la hidratación coincidan.
  if (!isClient) {
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label="Cambiar tema"
        className="pointer-events-none"
        suppressHydrationWarning
      >
        <Sun className="h-4 w-4" />
      </Button>
    )
  }

  const isDark = resolvedTheme === 'dark'

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  )
}
