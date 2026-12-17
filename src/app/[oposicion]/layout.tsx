import { notFound } from 'next/navigation'
import { BarraLateral } from '@/components/navegacion/barra-lateral'
import { isOposicionSlug, OPOSICION_SLUGS } from '@/lib/oposiciones'

// Las páginas de la oposición (temario, tema, tests, taller, planificador…)
// comparten la barra lateral de secciones. La portada, /cuenta y /login no.

// Exportación estática: el segmento [oposicion] solo existe para las tres
// oposiciones. Las páginas pueden repetir generateStaticParams; con este basta
// para que una página nueva bajo [oposicion] se genere sin añadir nada.
export const dynamicParams = false

export function generateStaticParams() {
  return OPOSICION_SLUGS.map((oposicion) => ({ oposicion }))
}

export default async function OposicionLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ oposicion: string }>
}) {
  const { oposicion } = await params
  if (!isOposicionSlug(oposicion)) notFound()

  return (
    <div data-oposicion={oposicion} className="lg:flex">
      <BarraLateral oposicion={oposicion} />
      {/* min-w-0: el contenido ocupa el resto del ancho sin desbordar. */}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
