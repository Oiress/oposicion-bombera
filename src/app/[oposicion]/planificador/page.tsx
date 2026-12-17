import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PlanificadorPage } from '@/components/planificador/planificador-page'
import { getOposicion, OPOSICION_SLUGS } from '@/lib/oposiciones'

// Una página estática por oposición. El plan es de cada cuenta: se carga en el
// navegador con la sesión (no hay nada privado en el HTML).

export const dynamicParams = false

export function generateStaticParams() {
  return OPOSICION_SLUGS.map((oposicion) => ({ oposicion }))
}

interface Props {
  params: Promise<{ oposicion: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { oposicion } = await params
  const info = getOposicion(oposicion)
  return {
    title: info ? `Planificador — ${info.nombre}` : 'Planificador',
    robots: { index: false },
  }
}

export default async function Page({ params }: Props) {
  const { oposicion } = await params
  const info = getOposicion(oposicion)
  if (!info) notFound()
  return <PlanificadorPage oposicion={info} />
}
