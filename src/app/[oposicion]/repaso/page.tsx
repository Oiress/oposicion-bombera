import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TallerRepaso } from '@/components/repaso/taller-repaso'
import { getOposicion, OPOSICION_SLUGS } from '@/lib/oposiciones'

// Una página estática por oposición; los apartados se cargan en el navegador
// con la sesión de la usuaria.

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
    title: info ? `Taller del repaso — ${info.nombre}` : 'Taller del repaso',
    robots: { index: false },
  }
}

export default async function Page({ params }: Props) {
  const { oposicion } = await params
  const info = getOposicion(oposicion)
  if (!info) notFound()
  return <TallerRepaso oposicion={info} />
}
