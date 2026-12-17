'use client'

import { usePathname } from 'next/navigation'
import { Menu } from 'lucide-react'
import { isOposicionSlug } from '@/lib/oposiciones'
import { cn } from '@/lib/utils'
import { ID_BOTON_MENU, ID_CAJON, useCajonSecciones } from './estado'

/**
 * Botón de la barra superior que abre el cajón de secciones en móvil y tableta
 * (< 1024 px). Solo aparece dentro de una oposición, que es donde hay barra
 * lateral; se decide por la ruta para que ya venga en el HTML estático.
 */
export function BotonMenuSecciones({ className }: { className?: string }) {
  const pathname = usePathname() ?? '/'
  const abiertoEn = useCajonSecciones((s) => s.abiertoEn)
  const abrir = useCajonSecciones((s) => s.abrir)
  const cerrar = useCajonSecciones((s) => s.cerrar)

  if (!isOposicionSlug(pathname.split('/')[1])) return null
  const abierto = abiertoEn === pathname

  return (
    <button
      type="button"
      id={ID_BOTON_MENU}
      className={cn(className, 'size-9 shrink-0 px-0 lg:hidden')}
      aria-label="Secciones"
      aria-expanded={abierto}
      aria-controls={ID_CAJON}
      onClick={() => (abierto ? cerrar() : abrir(pathname))}
    >
      <Menu className="size-5" aria-hidden="true" />
    </button>
  )
}
