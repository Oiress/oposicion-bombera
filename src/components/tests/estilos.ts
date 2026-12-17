import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Botón principal del apartado de tests (color de acento de la oposición). */
export const ACCION_PRINCIPAL = cn(
  buttonVariants(),
  'h-10 bg-acento px-4 text-acento-foreground hover:bg-acento/90 [a]:hover:bg-acento/90',
)

/** Botón secundario (borde). */
export const ACCION_SECUNDARIA = cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4')
